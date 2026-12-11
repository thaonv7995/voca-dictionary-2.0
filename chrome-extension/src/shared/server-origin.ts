export function normalizeServerOrigin(input: string): string {
  const text = input.trim();
  if (!text || /[\s\\*?#]/u.test(text)) throw new Error("Nhập URL gốc của máy chủ Voca.");

  const loopback = /^(?:localhost|127\.0\.0\.1)(?::|\/|$)/iu.test(text);
  const address = text.includes("://") ? text : (loopback ? "http://" : "https://") + text;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new Error("URL máy chủ không hợp lệ.");
  }

  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new Error("Dùng HTTPS cho máy chủ Voca. HTTP chỉ dùng với localhost hoặc 127.0.0.1.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.hostname.includes("*")) {
    throw new Error("Chỉ nhập tên máy chủ và cổng nếu có, ví dụ https://voca.example.com.");
  }
  return url.origin;
}

export function serverPermission(origin: string): chrome.permissions.Permissions {
  return { origins: [origin + "/*"] };
}
