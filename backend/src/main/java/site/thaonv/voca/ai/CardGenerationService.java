package site.thaonv.voca.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import site.thaonv.voca.ai.AiConfigResolver.LlmConfig;
import site.thaonv.voca.card.Card;
import site.thaonv.voca.card.CardDto;
import site.thaonv.voca.card.CardService;
import site.thaonv.voca.common.ApiException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

/**
 * Generates a vocabulary card's content via the LLM (JSON only — no PNG image in v2) and persists it.
 *
 * <p>Two modes. Synchronous (default) holds the request until the LLM answers and returns the
 * finished card. Background ({@code async}) saves the bare word at once, returns it as
 * {@code generationStatus=pending} and lets the LLM fill it in afterwards — the caller is not kept
 * waiting for the slowest step of the whole API.
 */
@Service
public class CardGenerationService {

    private static final Logger log = LoggerFactory.getLogger(CardGenerationService.class);

    /** Cap on concurrent background generations so a bulk import cannot flood the LLM provider. */
    private static final int MAX_BACKGROUND_GENERATIONS = 4;

    private final LlmClient llm;
    private final AiConfigResolver resolver;
    private final PracticePrompts prompts;
    private final CardService cardService;
    private final ObjectMapper mapper;
    private final Executor background;
    private final Semaphore backgroundSlots = new Semaphore(MAX_BACKGROUND_GENERATIONS);

    @Autowired
    public CardGenerationService(LlmClient llm,
                                 AiConfigResolver resolver,
                                 PracticePrompts prompts,
                                 CardService cardService,
                                 ObjectMapper mapper) {
        this(llm, resolver, prompts, cardService, mapper, Executors.newVirtualThreadPerTaskExecutor());
    }

    CardGenerationService(LlmClient llm,
                          AiConfigResolver resolver,
                          PracticePrompts prompts,
                          CardService cardService,
                          ObjectMapper mapper,
                          Executor background) {
        this.llm = llm;
        this.resolver = resolver;
        this.prompts = prompts;
        this.cardService = cardService;
        this.mapper = mapper;
        this.background = background;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverOrphanedGenerations() {
        int orphaned = cardService.failOrphanedGenerations();
        if (orphaned > 0) {
            log.info("Marked {} interrupted card generation(s) as failed; creating the word again retries them.", orphaned);
        }
    }

    public CardDto createFromWord(Long userId, String word, String requestedLanguage) {
        return createFromWord(userId, word, requestedLanguage, false);
    }

    /** Synchronous creation: returns the finished card (the caller waits for the LLM). */
    public CardDto createFromWord(Long userId, String word, String requestedLanguage, boolean preserveWord) {
        String w = requireWord(word);
        String language = CardService.normalizeLanguage(requestedLanguage);
        Card own = retryableOwnCard(userId, language, w);
        if (own == null) {
            CardDto copied = copyExisting(userId, language, w);
            if (copied != null) {
                return copied;
            }
        }

        Generated generated = generate(resolver.resolveCardLlm(userId), w, language);
        if (own != null) {
            // Retrying a failed card: its word/slug already exist, so only the content is replaced.
            return cardService.applyGenerated(own.getId(), toInput(own.getWord(), w, language, generated.entry()));
        }
        String cardWord = !preserveWord && generated.entry().hasNonNull("word") ? generated.entry().get("word").asText() : w;
        return cardService.create(toInput(cardWord, w, language, generated.entry()), userId);
    }

    /**
     * Background creation: the card is saved and returned immediately. A word someone already
     * generated is copied and comes back {@code ready}; otherwise it comes back {@code pending} and
     * turns {@code ready} (or {@code failed}) once the LLM has answered — poll the card to find out.
     */
    public CardDto createFromWordAsync(Long userId, String word, String requestedLanguage) {
        String w = requireWord(word);
        String language = CardService.normalizeLanguage(requestedLanguage);
        Card own = retryableOwnCard(userId, language, w);
        if (own == null) {
            CardDto copied = copyExisting(userId, language, w);
            if (copied != null) {
                return copied;
            }
        }

        // Resolve the provider now: a missing/invalid LLM config must fail this request, not
        // silently leave a card stuck behind a background error.
        LlmConfig cfg = resolver.resolveCardLlm(userId);
        CardDto pending = own != null
                ? cardService.setGenerationStatus(own.getId(), CardService.STATUS_PENDING)
                : cardService.createPending(w, language, userId);
        Long cardId = pending.id();
        String cardWord = pending.word();
        background.execute(() -> fill(cardId, cfg, cardWord, w, language));
        return pending;
    }

    private void fill(Long cardId, LlmConfig cfg, String cardWord, String requestedWord, String language) {
        boolean acquired = false;
        try {
            backgroundSlots.acquire();
            acquired = true;
            Generated generated = generate(cfg, requestedWord, language);
            cardService.applyGenerated(cardId, toInput(cardWord, requestedWord, language, generated.entry()));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            markFailed(cardId);
        } catch (RuntimeException ex) {
            // The word itself may be private; the card id is enough to find it.
            log.warn("Background card generation failed cardId={} error={}", cardId, ex.getClass().getSimpleName());
            markFailed(cardId);
        } finally {
            if (acquired) {
                backgroundSlots.release();
            }
        }
    }

    private void markFailed(Long cardId) {
        try {
            cardService.setGenerationStatus(cardId, CardService.STATUS_FAILED);
        } catch (RuntimeException ex) {
            log.warn("Could not mark card {} as failed: {}", cardId, ex.getClass().getSimpleName());
        }
    }

    private static String requireWord(String word) {
        if (word == null || word.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_WORD", "word is required.");
        }
        return word.trim();
    }

    /** The caller's own card when it may be regenerated (a failed generation); null when there is none. */
    private Card retryableOwnCard(Long userId, String language, String w) {
        Card own = cardService.findOwn(userId, language, w);
        if (own == null) {
            return null;
        }
        if (!CardService.STATUS_FAILED.equals(own.getGenerationStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "CARD_EXISTS", "Từ '" + w + "' đã có trong danh sách của bạn.");
        }
        return own;
    }

    /** Someone already generated this word — reuse its content instead of spending LLM tokens again. */
    private CardDto copyExisting(Long userId, String language, String w) {
        Card existing = cardService.findReusable(language, w);
        return existing != null ? cardService.copyToUser(existing, userId) : null;
    }

    private record Generated(JsonNode entry) {
    }

    private Generated generate(LlmConfig cfg, String w, String language) {
        String prompt = prompts.cardCreationPrompt(List.of(w), language);

        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(message("system", "Return only valid JSON matching the requested schema."));
        messages.add(message("user", prompt));

        String text = llm.complete(cfg, messages);
        return new Generated(firstEntry(extractJson(text)));
    }

    private CardService.CardInput toInput(String cardWord, String requestedWord, String language, JsonNode e) {
        String pos = text(e, "partOfSpeech");
        String topic = text(e, "topic");
        List<String> tags = new ArrayList<>();
        if (topic != null) tags.add(topic.toLowerCase());
        if (pos != null) tags.add(pos.toLowerCase());
        tags.add("custom");

        return new CardService.CardInput(
                cardWord,
                null,
                language,
                text(e, "pronunciation"),
                text(e, "pronunciation"),
                text(e, "frequency"),
                text(e, "meaningEn"),
                text(e, "meaningVi"),
                stringList(e, "useCases"),
                stringList(e, "examples"),
                text(e, "memoryTip"),
                text(e, "toeicTrap"),
                pos,
                topic,
                tags,
                requestedWord,
                text(e, "practicePrompt"),
                text(e, "answer"),
                "new",
                null);
    }

    private JsonNode extractJson(String text) {
        if (text == null || text.isBlank()) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "Empty LLM response.");
        }
        String t = text.trim();
        if (t.startsWith("```")) {
            t = t.replaceAll("(?s)^```[a-zA-Z]*", "").replaceAll("```\\s*$", "").trim();
        }
        int arr = t.indexOf('[');
        int obj = t.indexOf('{');
        int start;
        char open;
        if (arr >= 0 && (obj < 0 || arr < obj)) {
            start = arr;
            open = '[';
        } else {
            start = obj;
            open = '{';
        }
        if (start < 0) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "No JSON found in LLM response.");
        }
        int end = open == '[' ? t.lastIndexOf(']') : t.lastIndexOf('}');
        if (end < start) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "Malformed JSON in LLM response.");
        }
        try {
            return mapper.readTree(t.substring(start, end + 1));
        } catch (Exception ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "Could not parse LLM JSON output.");
        }
    }

    private JsonNode firstEntry(JsonNode parsed) {
        if (parsed.isArray()) {
            if (parsed.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "LLM returned an empty array.");
            }
            return parsed.get(0);
        }
        for (String key : List.of("entries", "cards", "words")) {
            JsonNode arr = parsed.get(key);
            if (arr != null && arr.isArray() && !arr.isEmpty()) {
                return arr.get(0);
            }
        }
        if (parsed.hasNonNull("word")) {
            return parsed;
        }
        throw new ApiException(HttpStatus.BAD_GATEWAY, "LLM_PARSE_ERROR", "LLM JSON had no card entry.");
    }

    private static String text(JsonNode node, String field) {
        return node.hasNonNull(field) ? node.get(field).asText() : null;
    }

    private static List<String> stringList(JsonNode node, String field) {
        List<String> out = new ArrayList<>();
        JsonNode arr = node.get(field);
        if (arr != null && arr.isArray()) {
            arr.forEach(item -> out.add(item.asText()));
        }
        return out;
    }

    private static Map<String, Object> message(String role, String content) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("role", role);
        m.put("content", content);
        return m;
    }
}
