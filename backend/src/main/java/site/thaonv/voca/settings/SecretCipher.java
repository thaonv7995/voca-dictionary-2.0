package site.thaonv.voca.settings;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;

/**
 * Encrypts the provider API keys users store on the server (AES-256-GCM).
 *
 * <p>The columns were always named {@code *_api_key_enc} but held plain text, so a database dump or
 * backup exposed every user's LLM/TTS key. Stored form is now {@code enc:v1:<base64(iv || ciphertext)>};
 * a value without that prefix is a key saved by an older release and is read as-is until it is
 * re-sealed at startup.
 *
 * <p>The key comes from {@code app.secrets.key} (VOCA_SECRETS_KEY) and falls back to the JWT secret,
 * so an existing deployment gains encryption without new configuration. Decryption also tries the
 * JWT secret and the built-in development secret, so introducing VOCA_SECRETS_KEY or a real
 * VOCA_JWT_SECRET later does not strand keys sealed before; such values are re-sealed with the
 * current secret at startup. Any other change of the sealing secret makes a value unreadable and
 * the user re-enters the key.
 */
@Component
public class SecretCipher {

    private static final Logger log = LoggerFactory.getLogger(SecretCipher.class);
    private static final String PREFIX = "enc:v1:";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    /** The JWT secret application.yml ships for local development. */
    private static final String DEV_JWT_SECRET = "dev-only-change-me-please-32bytes-minimum-secret-key-0001";

    private final SecretKeySpec sealKey;
    private final List<SecretKeySpec> openKeys = new ArrayList<>();
    private final SecureRandom random = new SecureRandom();

    public SecretCipher(@Value("${app.secrets.key:}") String secretsKey,
                        @Value("${app.jwt.secret:}") String jwtSecret) {
        String primary = notBlank(secretsKey) ? secretsKey : jwtSecret;
        if (!notBlank(primary)) {
            throw new IllegalStateException("app.secrets.key or app.jwt.secret must be set to protect stored API keys.");
        }
        this.sealKey = derive(primary);
        this.openKeys.add(this.sealKey);
        for (String older : new String[] {jwtSecret, DEV_JWT_SECRET}) {
            if (notBlank(older) && !older.equals(primary)) {
                this.openKeys.add(derive(older));
            }
        }
    }

    /** True when the stored value is not protected by the current secret and should be sealed again. */
    public boolean needsReseal(String stored) {
        if (!notBlank(stored)) {
            return false;
        }
        return !isSealed(stored) || decrypt(stored, List.of(sealKey)) == null;
    }

    public static boolean isSealed(String stored) {
        return stored != null && stored.startsWith(PREFIX);
    }

    /** Encrypts a secret for storage. Null/blank stays null; an already sealed value is returned unchanged. */
    public String seal(String plaintext) {
        if (!notBlank(plaintext)) {
            return null;
        }
        if (isSealed(plaintext)) {
            return plaintext;
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, sealKey, new GCMParameterSpec(TAG_BITS, iv));
            byte[] ct = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(ct, 0, out, iv.length, ct.length);
            return PREFIX + Base64.getEncoder().encodeToString(out);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Could not encrypt secret", e);
        }
    }

    /**
     * Returns the secret behind a stored value: decrypted when sealed, unchanged when it is a
     * legacy plain-text value, and null when it cannot be opened with any configured secret.
     */
    public String open(String stored) {
        if (!notBlank(stored)) {
            return null;
        }
        if (!isSealed(stored)) {
            return stored;
        }
        String plain = decrypt(stored, openKeys);
        if (plain == null) {
            log.warn("A stored API key could not be decrypted (VOCA_SECRETS_KEY / VOCA_JWT_SECRET changed?). "
                    + "It is treated as not set; re-enter it in Settings.");
        }
        return plain;
    }

    private static String decrypt(String stored, List<SecretKeySpec> keys) {
        byte[] raw;
        try {
            raw = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
        } catch (IllegalArgumentException e) {
            return null;
        }
        if (raw.length <= IV_BYTES) {
            return null;
        }
        for (SecretKeySpec key : keys) {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, raw, 0, IV_BYTES));
                return new String(cipher.doFinal(raw, IV_BYTES, raw.length - IV_BYTES), StandardCharsets.UTF_8);
            } catch (GeneralSecurityException ignored) {
                // sealed with a different secret — try the next one
            }
        }
        return null;
    }

    private static SecretKeySpec derive(String secret) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(("voca:stored-api-keys:v1\n" + secret).getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(digest, "AES");
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static boolean notBlank(String v) {
        return v != null && !v.isBlank();
    }
}
