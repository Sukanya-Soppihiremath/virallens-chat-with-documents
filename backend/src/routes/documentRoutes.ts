import { generateAnswer } from "../utils/answer";
import { generateEmbedding } from "../utils/embedding";
import express, { Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import pdfParse from "pdf-parse";
import { randomUUID } from "crypto";

import { pool } from "../config/db";
import { authenticateUser } from "../middleware/authMiddleware";
import { chunkPageText } from "../utils/chunkText";

const router = express.Router();

// Create uploads folder if it does not exist
const uploadDirectory = path.resolve(process.cwd(), "uploads");

fs.mkdirSync(uploadDirectory, { recursive: true });

// Configure PDF upload
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDirectory,
    filename: (_req, _file, callback) => {
      callback(null, randomUUID() + ".pdf");
    },
  }),

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter: (_req, file, callback) => {
    if (
      file.mimetype !== "application/pdf" ||
      path.extname(file.originalname).toLowerCase() !== ".pdf"
    ) {
      return callback(new Error("Only PDF files are allowed"));
    }

    callback(null, true);
  },
});

// Upload PDF - login required
router.post(
  "/upload",
  authenticateUser,
  upload.single("file"),

  async (req: Request, res: Response) => {
    console.log("PDF UPLOAD ROUTE REACHED");

    if (!req.file || !req.userId) {
      return res.status(400).json({
        success: false,
        message: "Please select a PDF file",
      });
    }

    const pdfPath = req.file.path;
    const textPath = pdfPath + ".txt";

    try {
      // 1. Read the PDF file
      const fileBuffer = fs.readFileSync(pdfPath);

      // 2. Extract text page by page
      const pageTexts: string[] = [];

      const pdfData = await pdfParse(fileBuffer, {
        pagerender: async (pageData: any) => {
          const textContent = await pageData.getTextContent();

          let lastY: number | undefined;
          let pageText = "";

          for (const item of textContent.items) {
            if (!("str" in item)) {
              continue;
            }

            if (lastY !== item.transform[5]) {
              pageText += "\n";
            }

            pageText += item.str;
            lastY = item.transform[5];
          }

          pageTexts.push(pageText);

          return pageText;
        },
      });

      // 3. Check for readable text
      if (!pdfData.text.trim()) {
        return res.status(422).json({
          success: false,
          message: "No readable text found in this PDF",
        });
      }

      // 4. Save extracted text
      fs.writeFileSync(textPath, pdfData.text, "utf-8");

      // 5. Connect to database
      const client = await pool.connect();

      let chunksCreated = 0;

      try {
        // 6. Start transaction
        await client.query("BEGIN");

        // 7. Find the next document version
        const versionResult = await client.query(
          `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version
           FROM documents
           WHERE user_id = $1
           AND original_name = $2`,
          [req.userId, req.file.originalname]
        );

        const nextVersion = Number(
          versionResult.rows[0].next_version
        );

        // 8. Mark previous versions inactive
        await client.query(
          `UPDATE documents
           SET is_active = FALSE
           WHERE user_id = $1
           AND original_name = $2
           AND is_active = TRUE`,
          [req.userId, req.file.originalname]
        );

        // 9. Insert the new document
        const result = await client.query(
          `INSERT INTO documents
           (user_id, original_name, storage_path, file_size,
            page_count, version_number, is_active, status)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)
           RETURNING id, original_name, file_size,
                     page_count, version_number, status, created_at`,
          [
            req.userId,
            req.file.originalname,
            pdfPath,
            req.file.size,
            pdfData.numpages,
            nextVersion,
            "processed",
          ]
        );

        const document = result.rows[0] as unknown as {
          id: string;
          original_name: string;
          file_size: number | string;
          page_count: number;
          version_number: number;
          status: string;
        };

        // 10. Generate and save chunks page by page
        let globalChunkIndex = 0;

        for (
          let pageIndex = 0;
          pageIndex < pageTexts.length;
          pageIndex++
        ) {
          const pageNumber = pageIndex + 1;

          const chunks = chunkPageText(
            pageTexts[pageIndex],
            pageNumber
          );

          for (const chunk of chunks) {
  // Generate embedding for the text chunk
  const embedding = await generateEmbedding(chunk.content);

  // Convert embedding array into pgvector format
  const embeddingString = `[${embedding.join(",")}]`;

  // Save text and embedding together
  await client.query(
    `INSERT INTO document_chunks
     (document_id, chunk_index, page_number, content, embedding)
     VALUES ($1, $2, $3, $4, $5::vector)`,
    [
      document.id,
      globalChunkIndex,
      chunk.pageNumber,
      chunk.content,
      embeddingString,
    ]
  );

  globalChunkIndex++;
  chunksCreated++;
}
        }

        // 11. Commit transaction
        await client.query("COMMIT");

        // 12. Return successful response
        return res.status(201).json({
          success: true,
          message: "PDF uploaded and chunks saved successfully",

          document: {
            id: document.id,
            name: document.original_name,
            size: Number(document.file_size),
            pages: document.page_count,
            version: document.version_number,
            extractedCharacters: pdfData.text.length,
            chunksCreated,
            status: document.status,
          },
        });

      } catch (error) {
        // Roll back database changes if anything fails
        await client.query("ROLLBACK");
        throw error;

      } finally {
        // Release database connection
        client.release();
      }

    } catch (error) {
      // Display detailed error information
      console.error("========== PDF UPLOAD ERROR ==========");

      if (error instanceof Error) {
        console.error("Error name:", error.name);
        console.error("Error message:", error.message);
        console.error("Error stack:", error.stack);
      } else {
        console.error("Unknown error:", error);
      }

      console.error("======================================");

      // Remove uploaded files if processing or saving fails
      for (const filePath of [pdfPath, textPath]) {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }

      return res.status(500).json({
        success: false,
        message: "Failed to process and save PDF",
      });
    }
  }
);


router.post(
  "/search",
  authenticateUser,
  async (req: Request, res: Response) => {
    try {
      const { question } = req.body;

      if (
        typeof question !== "string" ||
        !question.trim() ||
        question.length > 1000
      ) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid question (maximum 1000 characters)",
        });
      }

      // Convert the user's question into an embedding
      const queryEmbedding = await generateEmbedding(
        question.trim(),
        "RETRIEVAL_QUERY"
      );

      const embeddingString = `[${queryEmbedding.join(",")}]`;

      // Find the five most relevant chunks belonging to this user
      const result = await pool.query(
        `SELECT
           d.id AS document_id,
           d.original_name,
           d.version_number,
           c.chunk_index,
           c.page_number,
           c.content,
           1 - (c.embedding <=> $1::vector) AS similarity
         FROM document_chunks c
         JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = $2
           AND d.is_active = TRUE
           AND d.status = 'processed'
           AND c.embedding IS NOT NULL
         ORDER BY c.embedding <=> $1::vector
         LIMIT 5`,
        [embeddingString, req.userId]
      );

      return res.status(200).json({
        success: true,
        question: question.trim(),
        results: result.rows,
      });
    } catch (error) {
      console.error("Semantic search error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to search documents",
      });
    }
  }
);


 // Get all active documents belonging to the logged-in user
router.get("/", authenticateUser, async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT
         id,
         original_name,
         file_size,
         page_count,
         version_number,
         status,
         created_at
       FROM documents
       WHERE user_id = $1 AND is_active = TRUE
       ORDER BY created_at DESC`,
      [req.userId]
    );

    return res.status(200).json({
      success: true,
      documents: result.rows,
    });
  } catch (error) {
    console.error("Fetch documents error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch documents",
    });
  }
});



router.post(
  "/chat",
  authenticateUser,
  async (req: Request, res: Response) => {
    try {
      const { question } = req.body;

      if (
        typeof question !== "string" ||
        !question.trim() ||
        question.length > 1000
      ) {
        return res.status(400).json({
          success: false,
          message: "Please provide a valid question",
        });
      }

      // Step 1: Generate question embedding
      const queryEmbedding = await generateEmbedding(
        question.trim(),
        "RETRIEVAL_QUERY"
      );

      const embeddingString = `[${queryEmbedding.join(",")}]`;

      // Step 2: Retrieve relevant document chunks
      const result = await pool.query(
        `SELECT
           d.id AS document_id,
           d.original_name,
           d.version_number,
           c.chunk_index,
           c.page_number,
           c.content,
           1 - (c.embedding <=> $1::vector) AS similarity
         FROM document_chunks c
         JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = $2
           AND d.is_active = TRUE
           AND d.status = 'processed'
           AND c.embedding IS NOT NULL
         ORDER BY c.embedding <=> $1::vector
         LIMIT 5`,
        [embeddingString, req.userId]
      );

      const chunks = result.rows;

      // Step 3: Handle questions with no matching documents
      if (chunks.length === 0) {
        return res.status(200).json({
          success: true,
          answer: "I couldn't find this information in your documents.",
          sources: [],
        });
      }

      // Step 4: Generate an AI answer
      const answer = await generateAnswer(
        question.trim(),
        chunks
      );

      // Step 5: Prepare source citations
      const sources = chunks.map((chunk: any, index: number) => ({
        source: `Source ${index + 1}`,
        documentId: chunk.document_id,
        documentName: chunk.original_name,
        version: chunk.version_number,
        pageNumber: chunk.page_number,
        similarity: Number(chunk.similarity),
      }));

      return res.status(200).json({
        success: true,
        question: question.trim(),
        answer,
        sources,
      });
    } catch (error) {
      console.error("Document chat error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to generate an answer",
      });
    }
  }
);


// Permanently delete a document

// Permanently delete a document and all its versions
router.delete(
  "/:id",
  authenticateUser,
  async (req: Request, res: Response) => {
    const documentId = req.params.id;
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // Find the selected document
      const selected = await client.query(
        `SELECT original_name
         FROM documents
         WHERE id = $1 AND user_id = $2`,
        [documentId, req.userId]
      );

      if (selected.rows.length === 0) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          success: false,
          message: "Document not found",
        });
      }

      const originalName = selected.rows[0].original_name;

      // Get every stored version of this document
      const versions = await client.query(
        `SELECT storage_path
         FROM documents
         WHERE user_id = $1 AND original_name = $2
         FOR UPDATE`,
        [req.userId, originalName]
      );

      // Delete all versions.
      // Related chunks are deleted automatically through ON DELETE CASCADE.
      await client.query(
        `DELETE FROM documents
         WHERE user_id = $1 AND original_name = $2`,
        [req.userId, originalName]
      );

      await client.query("COMMIT");

      // Remove the PDF and extracted text files from storage
      for (const row of versions.rows) {
        const safePath = path.resolve(row.storage_path);
        const relativePath = path.relative(uploadDirectory, safePath);

        if (
          relativePath &&
          !relativePath.startsWith("..") &&
          !path.isAbsolute(relativePath)
        ) {
          for (const filePath of [safePath, safePath + ".txt"]) {
            try {
              if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
              }
            } catch (fileError) {
              console.error("File deletion failed:", fileError);
            }
          }
        }
      }

      return res.status(200).json({
        success: true,
        message: "Document and all its versions permanently deleted",
      });
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Document deletion error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to delete document",
      });
    } finally {
      client.release();
    }
  }
);


export default router;
