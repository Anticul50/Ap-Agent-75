package ro.accesspower.agent.memory

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * AccessPower Persistent Memory Engine — Room / SQLite Entity.
 * Stores all 15 cognitive memory layers locally on Samsung Galaxy A34 with
 * optional Google Tink AES-256-GCM encrypted payload blobs.
 */
@Entity(tableName = "ap_memories")
data class PersistentMemoryEntity(
    @PrimaryKey val id: String,
    val memoryKey: String,
    val memoryValue: String,
    val memoryType: String, // personala..inter_agent
    val priority: Int = 2,
    val source: String = "Android",
    val encryptedBlob: String? = null,
    val updatedAtEpochMs: Long = System.currentTimeMillis(),
    val supersededBy: String? = null
)

@Dao
interface PersistentMemoryDao {
    @Query("SELECT * FROM ap_memories WHERE supersededBy IS NULL ORDER BY priority ASC, updatedAtEpochMs DESC")
    suspend fun getActiveMemories(): List<PersistentMemoryEntity>

    @Query("SELECT * FROM ap_memories WHERE memoryType = :type AND supersededBy IS NULL")
    suspend fun getByType(type: String): List<PersistentMemoryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: PersistentMemoryEntity)

    @Query("DELETE FROM ap_memories WHERE id = :id")
    suspend fun deleteById(id: String)
}
