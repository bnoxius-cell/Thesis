// Revoking a download's object URL at once cancels the save in Firefox and Safari.
const REVOKE_MS = 60_000;

// Saves bytes already in memory as a file, without leaving the page.
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
}
