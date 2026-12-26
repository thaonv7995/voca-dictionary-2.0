package site.thaonv.voca.card;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

public interface CardRepository extends JpaRepository<Card, Long> {

    // ---- Global (any owner) — used only for the copy-on-add de-dup check ----
    List<Card> findTop5ByLanguageAndGenerationStatusAndWordIgnoreCaseOrderByIdAsc(
            String language, String generationStatus, String word);

    // ---- Per-owner (the normal app scope) ----
    List<Card> findByOwnerIdOrderByCreatedAtDesc(Long ownerId);

    List<Card> findByOwnerIdAndLanguage(Long ownerId, String language);

    Optional<Card> findFirstByOwnerIdAndSlugIgnoreCase(Long ownerId, String slug);

    Optional<Card> findFirstByOwnerIdAndWordIgnoreCase(Long ownerId, String word);

    Optional<Card> findFirstByOwnerIdAndLanguageAndWordIgnoreCase(Long ownerId, String language, String word);

    boolean existsByOwnerIdAndSlugIgnoreCase(Long ownerId, String slug);

    boolean existsByOwnerIdAndLanguageAndWordIgnoreCase(Long ownerId, String language, String word);

    long countByOwnerId(Long ownerId);

    void deleteByOwnerId(Long ownerId);

    /**
     * One row: (count, max id, sum of revisions) for the owner — the whole change signature without
     * loading a single card. revision is maintained by the trg_cards_touch trigger (V5).
     */
    @Query(value = "select count(*), coalesce(max(id), 0), coalesce(sum(revision), 0) "
            + "from cards where owner_id = :ownerId", nativeQuery = true)
    List<Object[]> changeStamp(@Param("ownerId") Long ownerId);

    /** A generation still pending at boot was orphaned by the restart — let the user retry it. */
    @Modifying
    @Transactional
    @Query("update Card c set c.generationStatus = 'failed' where c.generationStatus = 'pending'")
    int failOrphanedGenerations();

    @Query("select c from Card c "
            + "where c.ownerId = :ownerId "
            + "and (lower(c.word) like lower(concat('%', :q, '%')) "
            + "or lower(c.slug) like lower(concat('%', :q, '%'))) "
            + "order by c.word")
    List<Card> searchByOwner(@Param("ownerId") Long ownerId, @Param("q") String q, Pageable pageable);
}
