package site.thaonv.voca.ai;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import site.thaonv.voca.common.ApiException;

import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReadingPageTest {
    private static final String SNAPSHOT = "7d75c137-05a5-46fe-8069-61753e168418";

    @Test
    void parsesMarkedTextAcrossInlineTagsAndIgnoresOtherHtml() {
        String html = """
                <!DOCTYPE html><html><head><script src="https://example.invalid/script.js"></script></head>
                <body><nav>navigation</nav><p>%s<strong>%s</strong>%s<br>%s</p>
                <p hidden>hidden</p><input value="private"><p>%s</p></body></html>
                """.formatted(marked(3, "  We "), marked(3, "look forward"), marked(3, " to tea &amp; cake."),
                marked(3, "学以致用。"), marked(4, "Second paragraph."))
                .replace("<br>", start(3) + "<br>");
        var segments = ReadingPage.batches(SNAPSHOT, html).getFirst();
        assertEquals(2, segments.size());
        assertEquals(3, segments.getFirst().groupId());
        assertEquals(2, segments.getFirst().start());
        assertEquals("We look forward to tea & cake.\n学以致用。", segments.getFirst().block().text());
        assertEquals("Second paragraph.", segments.getLast().block().text());
    }

    @Test
    void decodesCompactSnapshotsAndKeepsOffsetsInOriginalGroups() {
        String html = "<body>" + marked(4, "  你好 &amp; &lt;article&gt;\nTea 🪴")
                + marked(9, "Hello world.") + "</body>";
        var batch = ReadingPage.batches(SNAPSHOT, html).getFirst();
        assertEquals(2, batch.size());
        assertEquals(4, batch.getFirst().groupId());
        assertEquals(2, batch.getFirst().start());
        assertEquals("你好 & <article>\nTea 🪴", batch.getFirst().block().text());
        assertEquals(9, batch.getLast().groupId());
    }

    @Test
    void packsUpToTwoThousandCharactersPerPageBatch() {
        String html = "<body>" + marked(1, "a".repeat(1_200)) + marked(2, "b".repeat(800))
                + marked(3, "c") + "</body>";
        var batches = ReadingPage.batches(SNAPSHOT, html);
        assertEquals(2, batches.size());
        assertEquals(2, batches.getFirst().size());
        assertEquals(3, batches.getLast().getFirst().groupId());
    }

    @Test
    void assignsSentenceGroupsSeparateIdsWithinTheSameRequest() {
        String text = "A reader looks forward to another chapter. ".repeat(24);
        var batches = ReadingPage.batches(SNAPSHOT, "<body>" + marked(8, text) + "</body>");
        assertEquals(1, batches.size());
        assertTrue(batches.getFirst().size() >= 3);
        for (var segment : batches.getFirst()) {
            assertEquals(8, segment.groupId());
            assertTrue(segment.block().text().endsWith("chapter."));
            assertTrue(text.startsWith(segment.block().text(), segment.start()));
        }
    }

    @Test
    void limitsReviewAndSkipsRepetitionsAndProperNames() {
        var review = new ReadingPage.CoverageReview();
        review.collect(0, 0, "word ".repeat(190), List.of());
        review.collect(1, 0, "Minh Phong, Huong, Anna, John, David, Jane, Alex, Morgan.", List.of());
        for (int i = 0; i < 50; i++) {
            review.collect(2, i * 100, "we always try to set aside some time for our children.", List.of());
        }
        assertTrue(review.batch().stream().allMatch(gap -> gap.groupId() == 2));
        assertTrue(review.batch().size() > 0 && review.batch().size() <= ReadingPage.MAX_BATCH_BLOCKS);
        assertTrue(review.batch().stream().mapToInt(gap -> gap.block().text().length()).sum() <= 1200);
    }

    @Test
    void keepsUtf16OffsetsAndBatchLimits() {
        String longText = "a".repeat(1499) + "🪴 " + "A sentence. ".repeat(300);
        String html = "<p>" + marked(0, longText) + "</p>" + IntStream.rangeClosed(1, 90)
                .mapToObj(id -> "<p>" + marked(id, "Another line.") + "</p>")
                .reduce("", String::concat);
        var batches = ReadingPage.batches(SNAPSHOT, html);
        assertTrue(batches.size() > 1);
        for (var batch : batches) {
            assertTrue(batch.size() <= ReadingPage.MAX_BATCH_BLOCKS);
            assertTrue(batch.stream().mapToInt(segment -> segment.block().text().length()).sum() <= ReadingPage.MAX_BATCH_LENGTH);
        }
        var longSegments = batches.stream().flatMap(List::stream).filter(segment -> segment.groupId() == 0).toList();
        assertTrue(longSegments.size() > 1);
        for (var segment : longSegments) {
            String text = segment.block().text();
            assertEquals(text, longText.substring(segment.start(), segment.start() + text.length()));
            assertFalse(Character.isHighSurrogate(text.charAt(text.length() - 1)));
        }
    }

    @Test
    void rejectsMismatchedMarkersAndOversizedUploads() {
        assertThrows(ApiException.class, () -> ReadingPage.batches(
                "2c9eb2d1-a06e-426c-80d0-b45fcf7ccdc9", "<p>" + marked(0, "Unmatched markers.") + "</p>"));
        ApiException error = assertThrows(ApiException.class,
                () -> ReadingPage.batches(SNAPSHOT, "é".repeat(4 * 1024 * 1024 + 1)));
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, error.getStatus());
    }

    static String marked(int group, String text) {
        return start(group) + text + "<!--voca:" + SNAPSHOT + ":end-->";
    }

    static String start(int group) {
        return "<!--voca:" + SNAPSHOT + ":" + group + "-->";
    }
}
