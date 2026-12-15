type ExportRecord = {
  district: string;
  legalDong: string;
  address: string;
  use: string;
  roof: string;
  area: number | null;
  hasGeometry: boolean;
  cnnRoof: string | null;
  cnnConfidence: number | null;
};

const escapeCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export function downloadRecordsCsv(rows: ExportRecord[]) {
  const headings = ["조사권역", "법정동", "주소", "주용도", "지붕코드", "건축면적(㎡)", "GIS결합상태", "CNN지붕판독", "CNN확신도"];
  const lines = rows.map((row) => [
    row.district, row.legalDong, row.address, row.use, row.roof,
    row.area ?? "", row.hasGeometry ? "도형있음" : "도형없음",
    row.cnnRoof ?? "", row.cnnConfidence ?? "",
  ].map(escapeCell).join(","));
  const blob = new Blob(["\uFEFF", headings.map(escapeCell).join(","), "\r\n", lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "roofinder-filtered-records.csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
