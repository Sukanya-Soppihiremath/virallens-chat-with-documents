
"use client";

import { useEffect, useState } from "react";

interface DocumentFile {
  id: string;
  name: string;
  size: string;
  pages: number;
}

export default function Home() {
  const [documents, setDocuments] = useState<DocumentFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
const [sources, setSources] = useState<any[]>([]);
const [chatLoading, setChatLoading] = useState(false);
const [email, setEmail] = useState("");
const [password, setPassword] = useState("");
const [loggedIn, setLoggedIn] = useState(false);
const [loginMessage, setLoginMessage] = useState("");
const [loginLoading, setLoginLoading] = useState(false);

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);

    if (!files.length) return;

    setUploading(true);
    setUploadMessage("");

    try {
      for (const file of files) {
        if (file.type !== "application/pdf") {
          setUploadMessage(`Invalid file: ${file.name}`);
          continue;
        }

        const formData = new FormData();
        formData.append("file", file);

        const token = sessionStorage.getItem("token");

if (!token) {
  throw new Error("Please log in first. Authentication token not found.");
}

        const response = await fetch(
  "http://localhost:5000/api/documents/upload",
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  }
);

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Upload failed");
        }

        setDocuments((previous) => [
          ...previous,
          {
            id: result.document.id,
            name: result.document.name,
            size:
              (result.document.size / 1024 / 1024).toFixed(2) +
              " MB",
            pages: result.document.pages,
          },
        ]);

        setUploadMessage(
          `${file.name} uploaded successfully!`
        );
      }
    } catch (error) {
      setUploadMessage(
        error instanceof Error ? error.message : "Upload failed"
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };


const handleChat = async (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();

  if (!question.trim()) return;

  setChatLoading(true);
  setAnswer("");
  setSources([]);

  try {
    const token = sessionStorage.getItem("token");

    if (!token) {
      throw new Error("Please log in first. Authentication token not found.");
    }

    const response = await fetch(
      "http://localhost:5000/api/documents/chat",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Failed to get AI answer");
    }

    setAnswer(result.answer);
    setSources(result.sources || []);
  } catch (error) {
    setAnswer(
      error instanceof Error ? error.message : "Something went wrong."
    );
  } finally {
    setChatLoading(false);
  }
};


const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();

  setLoginLoading(true);
  setLoginMessage("");

  try {
    const response = await fetch(
      "http://localhost:5000/api/auth/login",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Login failed");
    }

    sessionStorage.setItem("token", result.token);
    setLoggedIn(true);
    fetchDocuments();
    setLoginMessage("Login successful!");
    setPassword("");
  } catch (error) {
    setLoginMessage(
      error instanceof Error ? error.message : "Login failed"
    );
  } finally {
    setLoginLoading(false);
  }
};


const fetchDocuments = async () => {
  const token = sessionStorage.getItem("token");

  if (!token) return;

  try {
    const response = await fetch(
      "http://localhost:5000/api/documents",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Failed to fetch documents");
    }

    setDocuments(
      result.documents.map((doc: any) => ({
        id: doc.id,
        name: doc.original_name,
        size: doc.file_size,
        status: doc.status,
      }))
    );
  } catch (error) {
    console.error("Fetch documents error:", error);
  }
};

const handleLogout = () => {
  sessionStorage.removeItem("token");
  setLoggedIn(false);
  setDocuments([]);
  setAnswer("");
  setSources([]);
  setQuestion("");
  setUploadMessage("");
};

useEffect(() => {
  const token = sessionStorage.getItem("token");

  if (token) {
    setLoggedIn(true);
    fetchDocuments();
  }
}, []);


const removeDocument = async (id: string) => {
  const confirmDelete = window.confirm(
  "Are you sure you want to permanently delete this document and all its versions?"
);

if (!confirmDelete) return;
  const token = sessionStorage.getItem("token");

  if (!token) {
    setUploadMessage("Please log in first.");
    return;
  }

  try {
    const response = await fetch(
      `http://localhost:5000/api/documents/${id}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Deletion failed");
    }

    setDocuments((previous) =>
      previous.filter((doc) => doc.id !== id)
    );

    setUploadMessage("Document permanently deleted!");
  } catch (error) {
    setUploadMessage(
      error instanceof Error ? error.message : "Deletion failed"
    );
  }
};


  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex">

      {/* Sidebar */}
      <aside className="hidden md:flex w-64 bg-white border-r p-5 flex-col">
        <h1 className="text-2xl font-bold text-blue-600 mb-10">
          Viral<span className="text-slate-800">Lens.</span>
        </h1>

        <p className="text-xs text-slate-400 mb-3">WORKSPACE</p>

        <button className="bg-blue-50 text-blue-700 p-3 rounded-lg text-left">
          ◫ Documents
        </button>

        <button className="p-3 text-left text-slate-600">
          ◉ AI Chat
        </button>

        <button className="p-3 text-left text-slate-600">
          ⚙ Settings
        </button>

        <button
  onClick={handleLogout}
  className="w-full rounded-lg px-4 py-3 text-left text-red-500 hover:bg-red-50"
>
  Logout
</button>

        <div className="mt-auto border-t pt-5">
          <p className="font-semibold">My Workspace</p>
          <p className="text-xs text-slate-400">
            Personal account
          </p>
        </div>
      </aside>


     

{!loggedIn && (
  <div className="fixed inset-0 z-50 bg-slate-100 flex items-center justify-center p-5">
    <div className="bg-white rounded-2xl shadow-lg border p-8 w-full max-w-md">
      <h1 className="text-2xl font-bold text-blue-600 text-center">
        ViralLens
      </h1>

      <h2 className="text-xl font-semibold text-center mt-6">
        Welcome Back!
      </h2>

      <p className="text-sm text-slate-500 text-center mt-2">
        Login to access your document workspace.
      </p>

      <form onSubmit={handleLogin} className="mt-6 space-y-4">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          required
          className="w-full border rounded-lg p-3"
        />

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          required
          className="w-full border rounded-lg p-3"
        />

        <button
          type="submit"
          disabled={loginLoading}
          className="w-full bg-blue-600 text-white rounded-lg p-3 disabled:opacity-50"
        >
          {loginLoading ? "Logging in..." : "Login"}
        </button>
      </form>

      {loginMessage && (
        <p className="text-sm text-center mt-4 text-blue-600">
          {loginMessage}
        </p>
      )}
    </div>
  </div>
)}

      {/* Main */}
      <main className="flex-1 p-5 md:p-10">

        <header className="mb-10">
          <h2 className="text-2xl font-bold">
            Document Workspace
          </h2>
          <p className="text-slate-500 mt-1">
            Upload documents and get answers using AI.
          </p>
        </header>

        <section className="mb-8">
          <h2 className="text-xl font-semibold">
            Welcome to your AI workspace 👋
          </h2>
          <p className="text-slate-500 mt-2">
            Your documents, your knowledge, your answers.
          </p>
        </section>

        {/* Statistics */}
        <section className="grid sm:grid-cols-3 gap-4 mb-8">
          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-slate-500">Total Documents</p>
            <h3 className="text-3xl font-bold mt-2">
              {documents.length}
            </h3>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-slate-500">Supported Format</p>
            <h3 className="text-3xl font-bold mt-2">PDF</h3>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-slate-500">Backend</p>
            <h3 className="text-2xl font-bold mt-2 text-green-600">
              Connected
            </h3>
          </div>
        </section>

        {/* Upload */}
        <section className="bg-white border rounded-xl p-6 mb-8">
          <h2 className="text-lg font-semibold mb-2">
            Upload Documents
          </h2>

          <p className="text-sm text-slate-500 mb-5">
            Select PDF files to upload and extract their text.
          </p>

          <label className="border-2 border-dashed border-blue-300 bg-blue-50/40 rounded-xl p-10 flex flex-col items-center justify-center cursor-pointer hover:bg-blue-50">
            <span className="text-4xl mb-3">📄</span>

            <span className="font-semibold">
              Click to upload PDF files
            </span>

            <span className="text-xs text-slate-400 mt-2">
              Maximum file size: 10 MB
            </span>

            <input
              type="file"
              accept=".pdf,application/pdf"
              multiple
              disabled={uploading}
              onChange={handleUpload}
              className="hidden"
            />

            <span className="mt-4 bg-blue-600 text-white px-5 py-2 rounded-lg text-sm">
              {uploading ? "Uploading..." : "Choose Files"}
            </span>
          </label>

          {uploadMessage && (
            <p className="mt-4 text-sm text-blue-600">
              {uploadMessage}
            </p>
          )}
        </section>

        {/* Document List */}
        <section className="bg-white border rounded-xl p-6 mb-8">
          <h2 className="text-lg font-semibold mb-5">
            My Documents ({documents.length})
          </h2>

          {documents.length === 0 ? (
            <p className="text-center py-8 text-slate-400">
              No documents uploaded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex justify-between items-center border rounded-lg p-4"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">
                      📕 {doc.name}
                    </p>

                    <p className="text-xs text-slate-400 mt-1">
                      {doc.size} • {doc.pages} pages
                    </p>
                  </div>

                  <button
                    onClick={() => removeDocument(doc.id)}
                    className="text-red-500 text-sm ml-3"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AI Chat */}
        <section className="bg-white border rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-2">
            Chat with your Documents
          </h2>

          <p className="text-sm text-slate-500 mb-5">
            Ask questions about your uploaded documents.
          </p>

          
<div className="bg-slate-50 rounded-xl p-6 mb-5">
  {!answer && !chatLoading ? (
    <div className="text-center">
      <span className="text-4xl">🤖</span>
      <p className="font-semibold mt-3">
        Your AI assistant is waiting!
      </p>
      <p className="text-sm text-slate-400 mt-2">
        Ask a question about your uploaded documents.
      </p>
    </div>
  ) : (
    <div>
      <p className="font-semibold mb-3">AI Assistant</p>

      {chatLoading ? (
        <p className="text-blue-600">Thinking...</p>
      ) : (
        <p className="text-sm whitespace-pre-wrap leading-6">
          {answer}
        </p>
      )}

      {sources.length > 0 && !chatLoading && (
        <div className="mt-5 border-t pt-4">
          <p className="font-semibold text-sm mb-3">
            Sources
          </p>

          {sources.map((source, index) => (
            <div
              key={`${source.documentId}-${source.pageNumber}-${index}`}
              className="bg-white border rounded-lg p-3 mb-2"
            >
              <p className="text-sm font-medium">
                📄 {source.documentName}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Version {source.version} • Page {source.pageNumber}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )}
</div>


          <form
            onSubmit={handleChat}
            className="flex gap-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask something about your documents..."
              className="flex-1 min-w-0 border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-blue-400"
            />

            <button
              type="submit"
              disabled={!question.trim() || chatLoading}
              className="bg-blue-600 text-white px-5 rounded-lg disabled:opacity-50"
            >
              {chatLoading ? "Thinking..." : "Ask"}
            </button>
          </form>
        </section>

        <footer className="text-center text-xs text-slate-400 mt-10">
          © 2026 ViralLens. AI-powered document intelligence.
        </footer>

      </main>
    </div>
  );
}
