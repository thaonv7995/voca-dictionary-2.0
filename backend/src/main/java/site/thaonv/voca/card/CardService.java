package site.thaonv.voca.card;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import site.thaonv.voca.ai.HtmlSheetService;
import site.thaonv.voca.common.ApiException;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/** Vocabulary is per-user: every read/write is scoped to the owning user's id. */
@Service
public class CardService {

    private static final Set<String> LEVELS = Set.of("new", "learning", "known", "mastered");

    public static final String STATUS_READY = "ready";
    public static final String STATUS_PENDING = "pending";
    public static final String STATUS_FAILED = "failed";

    private final CardRepository cards;
    private final HtmlSheetService htmlSheetService;

    public CardService(CardRepository cards, HtmlSheetService htmlSheetService) {
        this.cards = cards;
        this.htmlSheetService = htmlSheetService;
    }

    public static String slugify(String value) {
        String slug = Normalizer.normalize(value, Normalizer.Form.NFKC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}]+", "-")
                .replaceAll("-+", "-")
                .replaceAll("^-|-$", "");
        return slug.isBlank() ? "word" : slug;
    }

    /** Canonical language code of a stored or filter value; unknown or missing values mean English. */
    public static String normalizeLanguage(String language) {
        return Languages.of(language).code();
    }

    /**
     * Canonical language code of a value a client asked to create a card in. A missing value means
     * English, but an unknown one is rejected so a word is never filed under the wrong language.
     */
    public static String requireLanguage(String language) {
        if (language == null || language.isBlank()) {
            return Languages.DEFAULT;
        }
        return Languages.find(language)
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_LANGUAGE",
                        "Unsupported language '" + language.trim() + "'. Supported: " + Languages.supportedCodes() + "."))
                .code();
    }

    public static String slugFor(String language, String word) {
        return Languages.of(language).slugPrefix() + slugify(word);
    }

    /** The slug for a new card: derived from the word, or a client-supplied one made safe. */
    static String slugFromInput(String language, String rawSlug, String word) {
        if (rawSlug == null || rawSlug.isBlank()) {
            return slugFor(language, word);
        }
        String prefix = Languages.of(language).slugPrefix();
        if (prefix.endsWith("_")) {
            // slugify() would turn the "_" of the language prefix into "-"; keep the prefix intact.
            String rest = rawSlug.startsWith(prefix) ? rawSlug.substring(prefix.length()) : rawSlug;
            return prefix + slugify(rest);
        }
        return slugify(rawSlug);
    }

    /**
     * Signature the clients poll with ifChangedSince to avoid re-downloading unchanged data.
     * One aggregate query (count, max id, sum of trigger-maintained revisions) — no cards are loaded.
     */
    public String manifestVersion(Long ownerId) {
        List<Object[]> rows = cards.changeStamp(ownerId);
        Object[] row = rows.isEmpty() ? new Object[]{0, 0, 0} : rows.get(0);
        return "cards:" + ownerId + ":" + number(row[0]) + ":" + number(row[1]) + ":" + number(row[2]);
    }

    private static String number(Object value) {
        return value == null ? "0" : new java.math.BigDecimal(value.toString()).toBigInteger().toString();
    }

    public List<CardDto> listAll(Long ownerId) {
        return cards.findByOwnerIdOrderByCreatedAtDesc(ownerId).stream().map(this::toDto).toList();
    }

    public CardDto getBySlug(String slug, Long ownerId) {
        return toDto(requireBySlug(slug, ownerId));
    }

    @Transactional
    public CardDto setLevel(String slug, String level, Long ownerId) {
        if (level == null || !LEVELS.contains(level)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_LEVEL", "Level must be one of " + LEVELS);
        }
        Card card = requireBySlug(slug, ownerId);
        card.setLevel(level);
        return toDto(card);
    }

    @Transactional
    public void deleteBySlug(String slug, Long ownerId) {
        cards.delete(requireBySlug(slug, ownerId));
    }

    /** Fills in missing meanings for the owner's cards matched by word. Returns how many were updated. */
    @Transactional
    public int fillMeanings(List<Map<String, String>> updates, Long ownerId) {
        int count = 0;
        for (Map<String, String> u : updates) {
            if (u == null) continue;
            String word = u.get("word");
            if (word == null || word.isBlank()) {
                continue;
            }
            Optional<Card> opt = cards.findFirstByOwnerIdAndWordIgnoreCase(ownerId, word.trim());
            if (opt.isEmpty()) {
                continue;
            }
            Card c = opt.get();
            if (u.get("meaningEn") != null) c.setMeaningEn(u.get("meaningEn"));
            if (u.get("meaningVi") != null) c.setMeaningVi(u.get("meaningVi"));
            count++;
        }
        return count;
    }

    /** Clears the owner's whole list. Their review states/logs cascade via the DB. */
    @Transactional
    public long deleteAll(Long ownerId) {
        long n = cards.countByOwnerId(ownerId);
        cards.deleteByOwnerId(ownerId);
        return n;
    }

    public boolean userHasWord(Long ownerId, String language, String word) {
        return cards.existsByOwnerIdAndLanguageAndWordIgnoreCase(ownerId, normalizeLanguage(language), word.trim());
    }

    /** The owner's own card for this word (any generation status), or null. */
    public Card findOwn(Long ownerId, String language, String word) {
        return cards.findFirstByOwnerIdAndLanguageAndWordIgnoreCase(ownerId, normalizeLanguage(language), word.trim())
                .orElse(null);
    }

    /**
     * Any user's finished card for this word that actually has content (for copy-on-add de-dup), or
     * null. Pending/failed cards and bare imports are skipped — copying those would hand the new
     * owner an empty card and block the LLM from ever filling it.
     */
    public Card findReusable(String language, String word) {
        return cards.findTop5ByLanguageAndGenerationStatusAndWordIgnoreCaseOrderByIdAsc(
                        normalizeLanguage(language), STATUS_READY, word.trim())
                .stream()
                .filter(c -> notBlank(c.getMeaningVi()) || notBlank(c.getMeaningEn()))
                .findFirst()
                .orElse(null);
    }

    /** Copies an existing card's content into a fresh card owned by ownerId (no LLM cost). Level starts at "new". */
    @Transactional
    public CardDto copyToUser(Card source, Long ownerId) {
        CardInput input = new CardInput(
                source.getWord(), source.getSlug(), source.getLanguage(), source.getIpa(), source.getPronunciation(), source.getFrequency(),
                source.getMeaningEn(), source.getMeaningVi(), source.getUseCases(), source.getExamples(), source.getMemoryTip(),
                source.getToeicTrap(), source.getPartOfSpeech(), source.getTopic(), source.getTags(), source.getKeyword(),
                source.getPracticePrompt(), source.getAnswer(), "new", null);
        return create(input, ownerId);
    }

    @Transactional
    public CardDto create(CardInput input, Long ownerId) {
        return persist(input, ownerId, STATUS_READY);
    }

    /**
     * Saves a bare card (word only) right away so the caller is not held for the LLM round trip;
     * {@link #applyGenerated} fills in the content when it arrives.
     */
    @Transactional
    public CardDto createPending(String word, String language, Long ownerId) {
        CardInput bare = new CardInput(word, null, language, null, null, null, null, null, null, null,
                null, null, null, null, List.of("custom"), word, null, null, "new", null);
        return persist(bare, ownerId, STATUS_PENDING);
    }

    /** Writes LLM-generated content onto an existing card and marks it ready. Word/slug/level are kept. */
    @Transactional
    public CardDto applyGenerated(Long cardId, CardInput input) {
        Card card = cards.findById(cardId).orElse(null);
        if (card == null) {
            return null; // deleted while the LLM was working
        }
        card.setIpa(input.ipa());
        card.setPronunciation(input.pronunciation() != null ? input.pronunciation() : input.ipa());
        card.setFrequency(input.frequency());
        card.setMeaningEn(input.meaningEn());
        card.setMeaningVi(input.meaningVi());
        card.setUseCases(nullSafe(input.useCases()));
        card.setExamples(nullSafe(input.examples()));
        card.setMemoryTip(input.memoryTip());
        card.setToeicTrap(input.toeicTrap());
        if (input.partOfSpeech() != null) card.setPartOfSpeech(input.partOfSpeech());
        if (input.topic() != null) card.setTopic(input.topic());
        card.setTags(nullSafe(input.tags()));
        card.setPracticePrompt(input.practicePrompt());
        card.setAnswer(input.answer());
        card.setGenerationStatus(STATUS_READY);
        cards.save(card);
        scheduleSheet(card);
        return toDto(card);
    }

    @Transactional
    public CardDto setGenerationStatus(Long cardId, String status) {
        Card card = cards.findById(cardId).orElse(null);
        if (card == null) {
            return null;
        }
        card.setGenerationStatus(status);
        return toDto(card);
    }

    /** Generations still pending at boot died with the previous process; flag them so they can be retried. */
    public int failOrphanedGenerations() {
        return cards.failOrphanedGenerations();
    }

    private CardDto persist(CardInput input, Long ownerId, String generationStatus) {
        if (ownerId == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "No owner for card.");
        }
        if (input.word() == null || input.word().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "MISSING_WORD", "word is required.");
        }
        String language = requireLanguage(input.language());
        String slug = slugFromInput(language, input.slug(), input.word());
        if (cards.existsByOwnerIdAndLanguageAndWordIgnoreCase(ownerId, language, input.word().trim())
                || cards.existsByOwnerIdAndSlugIgnoreCase(ownerId, slug)) {
            throw new ApiException(HttpStatus.CONFLICT, "CARD_EXISTS", "Từ '" + slug + "' đã có trong danh sách của bạn.");
        }
        Card card = new Card();
        card.setOwnerId(ownerId);
        card.setWord(input.word().trim());
        card.setLanguage(language);
        card.setSlug(slug);
        card.setIpa(input.ipa());
        card.setPronunciation(input.pronunciation() != null ? input.pronunciation() : input.ipa());
        card.setFrequency(input.frequency());
        card.setMeaningEn(input.meaningEn());
        card.setMeaningVi(input.meaningVi());
        card.setUseCases(nullSafe(input.useCases()));
        card.setExamples(nullSafe(input.examples()));
        card.setMemoryTip(input.memoryTip());
        card.setToeicTrap(input.toeicTrap());
        if (input.partOfSpeech() != null) card.setPartOfSpeech(input.partOfSpeech());
        if (input.topic() != null) card.setTopic(input.topic());
        card.setTags(nullSafe(input.tags()));
        card.setKeyword(input.keyword());
        card.setPracticePrompt(input.practicePrompt());
        card.setAnswer(input.answer());
        if (input.level() != null && LEVELS.contains(input.level())) card.setLevel(input.level());
        card.setDeckId(input.deckId());
        card.setGenerationStatus(generationStatus);
        cards.save(card);
        if (STATUS_READY.equals(generationStatus)) {
            scheduleSheet(card); // a pending card has nothing to print yet
        }
        return toDto(card);
    }

    /** Chinese cards get an A4 study sheet, rendered after the surrounding transaction commits. */
    private void scheduleSheet(Card card) {
        if (!"zh-CN".equalsIgnoreCase(card.getLanguage())) {
            return;
        }
        Long savedCardId = card.getId();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    htmlSheetService.generateSheetAsync(savedCardId);
                }
            });
        } else {
            htmlSheetService.generateSheetAsync(savedCardId);
        }
    }

    /** Word lookup within the owner's cards (exact then partial). Used by the /v1 API (owner = key holder). */
    public Map<String, Object> lookup(String word, Long ownerId) {
        String q = word.trim();
        Optional<Card> exact = cards.findFirstByOwnerIdAndSlugIgnoreCase(ownerId, q);
        if (exact.isEmpty()) {
            exact = cards.findFirstByOwnerIdAndWordIgnoreCase(ownerId, q);
        }

        List<Card> matches = new ArrayList<>();
        String matchType;
        if (exact.isPresent()) {
            matchType = "exact";
            matches.add(exact.get());
            for (Card c : cards.searchByOwner(ownerId, q, PageRequest.of(0, 8))) {
                if (!c.getId().equals(exact.get().getId())) {
                    matches.add(c);
                }
            }
        } else {
            matchType = "partial";
            matches.addAll(cards.searchByOwner(ownerId, q, PageRequest.of(0, 8)));
        }

        if (matches.isEmpty()) {
            return Map.of("found", false, "word", q);
        }
        List<CardDto> dtos = matches.stream().limit(8).map(this::toDto).toList();
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("found", true);
        res.put("word", q);
        res.put("matchType", matchType);
        res.put("card", dtos.get(0));
        res.put("cards", dtos);
        return res;
    }

    public CardDto toDto(Card c) {
        boolean isChinese = "zh-CN".equalsIgnoreCase(c.getLanguage());
        boolean hasHtml = c.isHasHtml() || (isChinese && htmlSheetService.hasSheet(c.getSlug()));
        String htmlUrl = isChinese ? "/api/cards/" + c.getId() + "/html" : null;
        return new CardDto(
                c.getId(), c.getSlug(), c.getWord(), c.getLanguage(), c.getIpa(), c.getPronunciation(), c.getFrequency(),
                c.getMeaningEn(), c.getMeaningVi(), c.getUseCases(), c.getExamples(), c.getMemoryTip(),
                c.getToeicTrap(), c.getPartOfSpeech(), c.getTopic(), c.getTags(), c.getKeyword(),
                c.getPracticePrompt(), c.getAnswer(), c.getLevel(),
                "/api/audio/" + c.getSlug(),
                hasHtml,
                htmlUrl,
                c.getCreatedAt(),
                c.getGenerationStatus());
    }

    public Card requireCard(String idOrSlug, Long ownerId) {
        Optional<Card> bySlug = cards.findFirstByOwnerIdAndSlugIgnoreCase(ownerId, idOrSlug);
        if (bySlug.isPresent()) {
            return bySlug.get();
        }
        if (idOrSlug.matches("\\d{1,18}")) {
            Long id = Long.parseLong(idOrSlug);
            return cards.findById(id)
                    .filter(c -> c.getOwnerId().equals(ownerId))
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Card not found: " + idOrSlug));
        }
        throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Card not found: " + idOrSlug);
    }

    private Card requireBySlug(String slug, Long ownerId) {
        return cards.findFirstByOwnerIdAndSlugIgnoreCase(ownerId, slug)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Card not found: " + slug));
    }

    private static boolean notBlank(String v) {
        return v != null && !v.isBlank();
    }

    private static List<String> nullSafe(List<String> in) {
        return in == null ? new ArrayList<>() : in;
    }

    public record CardInput(
            String word, String slug, String language, String ipa, String pronunciation, String frequency,
            String meaningEn, String meaningVi, List<String> useCases, List<String> examples,
            String memoryTip, String toeicTrap, String partOfSpeech, String topic, List<String> tags,
            String keyword, String practicePrompt, String answer, String level, Long deckId) {
    }
}
