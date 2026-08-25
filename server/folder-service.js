import { getGoogleAccessToken } from "./google-auth.js";
import { formatBytes } from "./monitoring-service.js";

const GCS_API_BASE = "https://storage.googleapis.com/storage/v1";

// In-memory short-lived cache (TTL: 15s to debounce rapid clicks, or bypassed on refresh)
const folderCache = new Map();
const CACHE_TTL_MS = 15 * 1000;

export class FolderService {
  constructor(config = {}) {
    this.projectId = config.projectId || process.env.GCP_PROJECT_ID || "daithuan-dms";
    this.bucketName = config.bucketName || process.env.GCS_BUCKET_NAME || "daithuan-dms-media";
  }

  /**
   * Lấy thống kê thư mục trực tiếp từ GCS API
   */
  async getFolderStats(prefix = "", forceRefresh = false, customBucket = "") {
    const bucket = customBucket || this.bucketName;
    const cacheKey = `${bucket}:${prefix}`;
    const now = Date.now();

    if (!forceRefresh && folderCache.has(cacheKey)) {
      const cached = folderCache.get(cacheKey);
      if (cached.expiresAt > now) {
        return cached.data;
      }
    }

    try {
      const token = await getGoogleAccessToken();
      
      // 1. Lấy danh sách prefixes (thư mục con) tại mức hiện tại
      const url = new URL(`${GCS_API_BASE}/b/${bucket}/o`);
      url.searchParams.set("delimiter", "/");
      if (prefix) url.searchParams.set("prefix", prefix);
      url.searchParams.set("maxResults", "1000");

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        throw new Error(`GCS List API failed with status ${res.status}`);
      }

      const data = await res.json();
      const directPrefixes = data.prefixes || [];
      const directItems = data.items || [];

      // 2. Với mỗi prefix, quét thống kê (bytes, file count, largest files)
      const folderPromises = directPrefixes.map((p) => this.scanPrefixStats(token, bucket, p));
      const folderStats = await Promise.all(folderPromises);

      // Thống kê files trực tiếp ở thư mục hiện tại (nếu có)
      let directFilesBytes = 0;
      let directFilesCount = directItems.length;
      for (const item of directItems) {
        directFilesBytes += parseInt(item.size || "0", 10);
      }

      const totalScannedBytes = folderStats.reduce((sum, f) => sum + f.totalBytes, 0) + directFilesBytes;
      const totalScannedObjects = folderStats.reduce((sum, f) => sum + f.totalObjects, 0) + directFilesCount;

      // Tính % tỷ lệ chiếm dụng cho từng thư mục
      const foldersWithPct = folderStats
        .map((f) => ({
          ...f,
          percentageOfParent: totalScannedBytes > 0 ? Number(((f.totalBytes / totalScannedBytes) * 100).toFixed(1)) : 0,
        }))
        .sort((a, b) => b.totalBytes - a.totalBytes);

      const result = {
        bucketName: bucket,
        currentPrefix: prefix,
        breadcrumbs: this.generateBreadcrumbs(prefix),
        totalFolders: foldersWithPct.length,
        totalBytes: totalScannedBytes,
        formattedTotalBytes: formatBytes(totalScannedBytes),
        totalObjects: totalScannedObjects,
        directFiles: {
          count: directFilesCount,
          totalBytes: directFilesBytes,
          formattedBytes: formatBytes(directFilesBytes),
        },
        folders: foldersWithPct,
        largestFolder: foldersWithPct[0] || null,
        mostFilesFolder: [...foldersWithPct].sort((a, b) => b.totalObjects - a.totalObjects)[0] || null,
        scannedAt: new Date().toISOString(),
      };

      folderCache.set(cacheKey, {
        data: result,
        expiresAt: now + CACHE_TTL_MS,
      });

      return result;
    } catch (err) {
      console.error(`Folder scan error for bucket ${bucket}:`, err);
      throw err;
    }
  }

  /**
   * Quét sâu các objects trong một prefix
   */
  async scanPrefixStats(token, bucket, prefix, maxItemsLimit = 5000) {
    let pageToken = "";
    let totalBytes = 0;
    let totalObjects = 0;
    const largestFiles = [];
    const storageClassCounts = {};

    do {
      const url = new URL(`${GCS_API_BASE}/b/${bucket}/o`);
      url.searchParams.set("prefix", prefix);
      url.searchParams.set("maxResults", "1000");
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) break;

      const data = await res.json();
      if (data.items) {
        for (const item of data.items) {
          const size = parseInt(item.size || "0", 10);
          const sClass = item.storageClass || "STANDARD";

          totalBytes += size;
          totalObjects++;

          storageClassCounts[sClass] = (storageClassCounts[sClass] || 0) + size;

          // Track top 5 largest files
          if (largestFiles.length < 5 || size > largestFiles[largestFiles.length - 1].size) {
            largestFiles.push({
              name: item.name,
              displayName: item.name.replace(prefix, ""),
              size,
              formattedSize: formatBytes(size),
              contentType: item.contentType || "application/octet-stream",
              updated: item.updated || item.timeCreated,
              storageClass: sClass,
            });
            largestFiles.sort((a, b) => b.size - a.size);
            if (largestFiles.length > 5) largestFiles.pop();
          }
        }
      }

      pageToken = data.nextPageToken;
    } while (pageToken && totalObjects < maxItemsLimit);

    const folderName = prefix.endsWith("/") ? prefix.slice(0, -1).split("/").pop() + "/" : prefix;

    return {
      name: folderName,
      fullPath: prefix,
      totalBytes,
      formattedBytes: formatBytes(totalBytes),
      totalObjects,
      avgFileSize: totalObjects > 0 ? formatBytes(Math.round(totalBytes / totalObjects)) : "0 B",
      storageClasses: storageClassCounts,
      largestFiles,
    };
  }

  generateBreadcrumbs(prefix) {
    if (!prefix) return [{ name: "root", path: "" }];

    const parts = prefix.split("/").filter(Boolean);
    const crumbs = [{ name: "root", path: "" }];
    let accumulated = "";

    for (const p of parts) {
      accumulated += `${p}/`;
      crumbs.push({ name: p, path: accumulated });
    }

    return crumbs;
  }
}
