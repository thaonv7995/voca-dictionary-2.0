import { AI_READING_TITLE, LOCAL_READING_TITLE, type ReadingMode } from "./messages";

export function readingAccessProblem(error: unknown, mode: ReadingMode) {
  const text = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (/no tab with id|no frame with id|frame was removed|tab (?:was|has been) closed/u.test(text)) {
    return { code: "PAGE_CHANGED", message: "Tab đã đóng hoặc chuyển trang. Hãy mở bài đọc và thử lại." };
  }
  if (/chrome(?:-extension)?:\/\/|extensions gallery|chromewebstore\.google\.com|chrome\.google\.com\/webstore|pdf viewer|edge:\/\//u.test(text)) {
    return { code: "UNSUPPORTED_PAGE", message: "Chrome giới hạn quyền đọc ở trang này. Hãy mở bài đọc trên một trang web thông thường." };
  }
  if (/cannot access|must request permission|missing host permission|not allowed to access/u.test(text)) {
    const action = mode === "ai" ? AI_READING_TITLE : LOCAL_READING_TITLE;
    return {
      code: "NO_TAB_ACCESS",
      message: "Chrome chưa cấp quyền đọc tab này. Bấm icon Voca trên chính tab đó hoặc chọn “" + action + "” từ menu chuột phải.",
    };
  }
  return {
    code: "READING_INJECTION_FAILED",
    message: "Chrome gặp lỗi khi mở chế độ đọc của Voca. Hãy tải lại trang và thử lại.",
  };
}
