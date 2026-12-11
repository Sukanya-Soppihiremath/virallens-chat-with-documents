
export interface DocumentChunk {
  content: string;
  pageNumber: number;
  chunkIndex: number;
}

export function chunkPageText(
  text: string,
  pageNumber: number,
  chunkSize: number = 1000,
  overlap: number = 200
): DocumentChunk[] {
  const cleanText = text.replace(/\s+/g, " ").trim();

  if (!cleanText) {
    return [];
  }

  const chunks: DocumentChunk[] = [];

  let start = 0;
  let chunkIndex = 0;

  while (start < cleanText.length) {
    const end = Math.min(start + chunkSize, cleanText.length);

    const content = cleanText.slice(start, end).trim();

    if (content) {
      chunks.push({
        content,
        pageNumber,
        chunkIndex,
      });

      chunkIndex++;
    }

    if (end === cleanText.length) {
      break;
    }

    start = end - overlap;
  }

  return chunks;
}
