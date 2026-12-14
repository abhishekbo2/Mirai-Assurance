import { useState } from "react";
import API from "../api";

export default function MedicalDownloadButton({ endpoint, className, children }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const response = await API.get(endpoint, { responseType: "blob" });
      const objectUrl = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = objectUrl;
      const disposition = response.headers["content-disposition"];
      link.download = disposition?.match(/filename="([^"]+)"/)?.[1] || "medical-document";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setError("Could not download this document.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={download} disabled={downloading}>
        {downloading ? "Downloading…" : children}
      </button>
      {error && <span role="alert" className="text-sm text-red-600">{error}</span>}
    </>
  );
}
