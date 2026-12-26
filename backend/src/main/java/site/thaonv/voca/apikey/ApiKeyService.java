package site.thaonv.voca.apikey;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Collection;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Issues, verifies and revokes third-party API keys. Stores only the SHA-256 hash of each key. */
@Service
public class ApiKeyService {

    private static final String PREFIX = "voca_";

    private static final long CACHE_TTL_MS = 60_000;
    private static final long TOUCH_INTERVAL_MS = 5 * 60_000;
    private static final int MAX_CACHED_KEYS = 10_000;

    /** What a request needs to know about a verified key — a snapshot, detached from the database. */
    public record VerifiedKey(Long keyId, Long clientId, String clientName, Long ownerUserId,
                              Set<String> scopes, Instant expiresAt) {
    }

    private record CachedKey(VerifiedKey key, long loadedAtMs) {
    }

    private final ApiKeyRepository keyRepo;
    private final SecureRandom random = new SecureRandom();
    private final ConcurrentHashMap<String, CachedKey> cache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Long> lastTouched = new ConcurrentHashMap<>();

    public ApiKeyService(ApiKeyRepository keyRepo) {
        this.keyRepo = keyRepo;
    }

    /** Result of issuing a key: the persisted entity + the plaintext (returned to the caller once). */
    public record IssuedKey(ApiKey key, String plaintext) {
    }

    @Transactional
    public IssuedKey issue(ApiClient client, String name, Collection<String> scopes, Instant expiresAt) {
        byte[] buf = new byte[24];
        random.nextBytes(buf);
        String plaintext = PREFIX + HexFormat.of().formatHex(buf);

        ApiKey key = new ApiKey();
        key.setClient(client);
        key.setName(name);
        key.setKeyPrefix(plaintext.substring(0, Math.min(13, plaintext.length())));
        key.setKeyHash(sha256(plaintext));
        key.setScopes(scopes == null ? "" : String.join(" ", scopes));
        key.setExpiresAt(expiresAt);
        keyRepo.save(key);
        return new IssuedKey(key, plaintext);
    }

    /**
     * Verifies a presented key. Returns empty if unknown/inactive/expired.
     *
     * <p>Every /v1 request used to cost a SELECT plus an UPDATE of last_used_at before any real work
     * started. A verified key is now remembered for a minute, and last_used_at is written at most
     * every few minutes — it is a "recently used" hint, not an audit trail. Revoking or deleting a
     * key clears the cache, so it stops working at once.
     */
    public Optional<VerifiedKey> verify(String plaintext) {
        if (plaintext == null || !plaintext.startsWith(PREFIX)) {
            return Optional.empty();
        }
        String hash = sha256(plaintext);
        long now = System.currentTimeMillis();
        CachedKey cached = cache.get(hash);
        VerifiedKey verified;
        if (cached != null && now - cached.loadedAtMs() < CACHE_TTL_MS) {
            verified = cached.key();
        } else {
            verified = load(hash);
            if (verified == null) {
                cache.remove(hash);
                return Optional.empty();
            }
            if (cache.size() >= MAX_CACHED_KEYS) {
                cache.clear();
            }
            cache.put(hash, new CachedKey(verified, now));
        }
        if (verified.expiresAt() != null && !verified.expiresAt().isAfter(Instant.now())) {
            cache.remove(hash);
            return Optional.empty();
        }
        touchLastUsed(verified.keyId(), now);
        return Optional.of(verified);
    }

    private VerifiedKey load(String hash) {
        ApiKey key = keyRepo.findByKeyHash(hash).orElse(null);
        if (key == null || !key.isActive() || key.getClient() == null
                || !"active".equalsIgnoreCase(key.getClient().getStatus())) {
            return null;
        }
        ApiClient client = key.getClient();
        return new VerifiedKey(key.getId(), client.getId(), client.getName(), client.getOwnerUserId(),
                Set.copyOf(key.scopeSet()), key.getExpiresAt());
    }

    private void touchLastUsed(Long keyId, long now) {
        Long previous = lastTouched.get(keyId);
        if (previous != null && now - previous < TOUCH_INTERVAL_MS) {
            return;
        }
        // Claim the slot first so concurrent requests do not all write.
        boolean claimed = previous == null
                ? lastTouched.putIfAbsent(keyId, now) == null
                : lastTouched.replace(keyId, previous, now);
        if (!claimed) {
            return;
        }
        try {
            keyRepo.touchLastUsed(keyId, Instant.ofEpochMilli(now));
        } catch (RuntimeException ex) {
            // A missed "last used" stamp must never fail the API call it belongs to.
            lastTouched.remove(keyId, now);
        }
    }

    /** Forget every cached key — call after anything that revokes or deletes keys or their clients. */
    public void evictAll() {
        cache.clear();
        lastTouched.clear();
    }

    @Transactional
    public void revoke(ApiKey key) {
        key.setStatus("revoked");
        key.setRevokedAt(Instant.now());
        keyRepo.save(key);
        evictAll();
    }

    @Transactional
    public void delete(ApiKey key) {
        keyRepo.delete(key);
        evictAll();
    }

    private static String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
