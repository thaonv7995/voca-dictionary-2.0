package site.thaonv.voca.ai;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Comment;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeTraversor;
import org.springframework.http.HttpStatus;
import site.thaonv.voca.common.ApiException;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

final class ReadingPage {
    static final int MAX_BLOCK_LENGTH = 1_500;
    static final int MAX_BATCH_LENGTH = 2_000;
    static final int MAX_BATCH_BLOCKS = 32;
    private static final int MAX_HTML_BYTES = 8 * 1024 * 1024;
    private static final int MAX_TEXT_LENGTH = 100_000;
    static final int MAX_BATCHES = 128;
    private static final Pattern GROUP_ID = Pattern.compile("[0-9]{1,6}");
    private static final Pattern SENTENCE_END = Pattern.compile("[.!?][”’\"']?(?:\\s|$)|[。！？；]");
    private static final int TARGET_BLOCK_LENGTH = 450;
    private static final Pattern REVIEW_WORD = Pattern.compile("\\b[a-z]+\\b|\\p{IsHan}");

    record Segment(int groupId, int start, PageAnalysisService.Block block) {}

    // One small follow-up for the whole page. Only examine gaps in successful results,
    // never retry failed provider requests or ask for an already annotated span again.
    static final class CoverageReview {
        private final List<Segment> gaps = new ArrayList<>();
        private int remaining = 1_200;

        void collect(int group, int offset, String text, List<PageAnalysisService.Term> terms) {
            int cursor = 0;
            for (var term : terms) {
                consider(group, offset, text, cursor, term.start());
                cursor = term.end();
            }
            consider(group, offset, text, cursor, text.length());
        }

        private void consider(int group, int offset, String text, int from, int to) {
            if (to - from < 8 || gaps.size() >= MAX_BATCH_BLOCKS || remaining < 8) return;
            while (from < to && !Character.isLetterOrDigit(text.codePointAt(from))) from++;
            String fragment = text.substring(from, to).stripTrailing();
            if (fragment.length() > remaining || REVIEW_WORD.matcher(fragment).results()
                    .map(match -> match.group()).distinct().limit(8).count() < 8) return;
            gaps.add(new Segment(group, offset + from, new PageAnalysisService.Block(gaps.size(), fragment)));
            remaining -= fragment.length();
        }

        List<Segment> batch() {
            return List.copyOf(gaps);
        }
    }

    private ReadingPage() {}

    static List<List<Segment>> batches(String snapshotId, String html) {
        if (snapshotId == null || html == null || html.isBlank()) throw invalidPage();
        String id;
        try {
            id = UUID.fromString(snapshotId).toString();
        } catch (IllegalArgumentException e) {
            throw invalidPage();
        }
        if (!id.equals(snapshotId)) throw invalidPage();
        if (html.length() > MAX_HTML_BYTES || html.getBytes(StandardCharsets.UTF_8).length > MAX_HTML_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "READING_HTML_TOO_LARGE", "HTML của trang vượt quá 8 MiB.");
        }

        String prefix = "voca:" + id + ":";
        Map<Integer, StringBuilder> groups = new LinkedHashMap<>();
        int[] textLength = {0};
        // The inert parse only reads browser-marked text. Scripts, attributes and other page metadata stay out of the AI input.
        NodeTraversor.traverse((node, depth) -> {
            if (!(node instanceof Comment comment) || !comment.getData().startsWith(prefix)) return;
            String group = comment.getData().substring(prefix.length());
            if (!GROUP_ID.matcher(group).matches()) return;
            var next = comment.nextSibling();
            String text;
            if (next instanceof TextNode part && part.nextSibling() instanceof Comment end
                    && end.getData().equals(prefix + "end")) {
                text = part.getWholeText();
            } else if (next instanceof Element element && element.normalName().equals("br")) {
                text = "\n";
            } else {
                return;
            }
            textLength[0] += text.length();
            if (textLength[0] > MAX_TEXT_LENGTH) throw textTooLarge();
            groups.computeIfAbsent(Integer.parseInt(group), key -> new StringBuilder()).append(text);
        }, Jsoup.parse(html).body());

        List<Segment> segments = new ArrayList<>();
        groups.forEach((group, text) -> splitGroup(group, text.toString(), segments));
        if (segments.isEmpty()) throw invalidPage();

        List<List<Segment>> batches = new ArrayList<>();
        List<Segment> batch = new ArrayList<>();
        int length = 0;
        for (Segment segment : segments) {
            int size = segment.block().text().length();
            if (batch.size() == MAX_BATCH_BLOCKS || length + size > MAX_BATCH_LENGTH) {
                batches.add(batch);
                batch = new ArrayList<>();
                length = 0;
            }
            batch.add(segment);
            length += size;
        }
        batches.add(batch);
        if (batches.size() > MAX_BATCHES) throw textTooLarge();
        return batches;
    }

    private static void splitGroup(int groupId, String text, List<Segment> result) {
        int start = 0;
        while (start < text.length()) {
            int end = Math.min(start + MAX_BLOCK_LENGTH, text.length());
            // Give long paragraphs several ids in the same request so the per-block term
            // limit doesn't cause the end of an article to go unanalysed.
            if (end - start > TARGET_BLOCK_LENGTH) {
                String window = text.substring(start, end);
                int boundary = 0;
                var sentences = SENTENCE_END.matcher(window);
                while (sentences.find()) {
                    if (sentences.end() > TARGET_BLOCK_LENGTH && boundary >= TARGET_BLOCK_LENGTH / 2) break;
                    boundary = sentences.end();
                    if (boundary >= TARGET_BLOCK_LENGTH) break;
                }
                if (boundary >= TARGET_BLOCK_LENGTH / 2) end = start + boundary;
                else if (end < text.length() && window.lastIndexOf(' ') >= MAX_BLOCK_LENGTH / 2) {
                    end = start + window.lastIndexOf(' ') + 1;
                }
                if (Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            String remaining = text.substring(start, end);
            String trimmedStart = remaining.stripLeading();
            String segment = trimmedStart.stripTrailing();
            if (!segment.isEmpty()) {
                int offset = start + remaining.length() - trimmedStart.length();
                result.add(new Segment(groupId, offset, new PageAnalysisService.Block(result.size(), segment)));
            }
            start = end;
        }
    }

    private static ApiException invalidPage() {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_READING_PAGE", "Không tìm thấy nội dung chữ có thể đánh dấu trong HTML.");
    }

    private static ApiException textTooLarge() {
        return new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "READING_TEXT_TOO_LARGE", "Trang có quá nhiều đoạn để phân tích trong một lần.");
    }
}
