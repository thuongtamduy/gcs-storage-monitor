import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import { MonitoringService } from "./monitoring-service.js";
import { FolderService } from "./folder-service.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, "..", "public");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(publicDir));

const monitoringService = new MonitoringService({
  projectId: process.env.GCP_PROJECT_ID || "daithuan-dms",
  bucketName: process.env.GCS_BUCKET_NAME || "daithuan-dms-media",
});

const folderService = new FolderService({
  projectId: process.env.GCP_PROJECT_ID || "daithuan-dms",
  bucketName: process.env.GCS_BUCKET_NAME || "daithuan-dms-media",
});

// Helper to get active bucket from query or env
function getBucket(req) {
  return (req.query.bucket && req.query.bucket.trim()) || process.env.GCS_BUCKET_NAME || "daithuan-dms-media";
}

// 0. Buckets list
app.get("/api/gcs/buckets", async (_req, res) => {
  try {
    const buckets = await monitoringService.listBuckets();
    res.json({
      projectId: process.env.GCP_PROJECT_ID || "daithuan-dms",
      defaultBucket: process.env.GCS_BUCKET_NAME || "daithuan-dms-media",
      buckets,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 1. Health & Connection Status
app.get("/api/gcs/health", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const status = await monitoringService.checkConnectionStatus(bucket);
    res.json(status);
  } catch (err) {
    res.status(500).json({
      live: false,
      status: "ERROR",
      message: err.message,
    });
  }
});

// 2. Storage Overview KPI & Breakdown
app.get("/api/gcs/overview", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const overview = await monitoringService.getOverview(bucket);
    res.json(overview);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      status: "ERROR",
    });
  }
});

// 3. Historical Time Series Data
app.get("/api/gcs/timeseries", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const timeframe = req.query.timeframe || "30d";
    const data = await monitoringService.getTimeSeries(timeframe, bucket);
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      status: "ERROR",
    });
  }
});

// 4. Network I/O & API Request Metrics
app.get("/api/gcs/network", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const timeframe = req.query.timeframe || "7d";
    const data = await monitoringService.getNetworkAndApiMetrics(timeframe, bucket);
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      status: "ERROR",
    });
  }
});

// 5. Folder & Directory Statistics
app.get("/api/gcs/folders", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const prefix = req.query.prefix || "";
    const refresh = req.query.refresh === "true";
    const stats = await folderService.getFolderStats(prefix, refresh, bucket);
    res.json(stats);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      status: "ERROR",
    });
  }
});

// 6. Detailed Monthly Billing & Cost Breakdown
app.get("/api/gcs/billing", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const billing = await monitoringService.getBillingBreakdown(bucket);
    res.json(billing);
  } catch (err) {
    res.status(500).json({
      error: err.message,
      status: "ERROR",
    });
  }
});

// 7. Force Re-sync
app.post("/api/gcs/sync", async (req, res) => {
  try {
    const bucket = getBucket(req);
    const status = await monitoringService.checkConnectionStatus(bucket);
    const overview = await monitoringService.getOverview(bucket);
    const folders = await folderService.getFolderStats("", true, bucket);
    const billing = await monitoringService.getBillingBreakdown(bucket);
    res.json({
      syncTime: new Date().toISOString(),
      bucket,
      status,
      overview,
      folders,
      billing,
    });
  } catch (err) {
    res.status(500).json({
      error: err.message,
    });
  }
});

// Fallback to index.html for SPA
app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, () => {
  console.log(`
  🚀 GCS Monitoring Dashboard running at: http://localhost:${PORT}
  📦 Default Target Bucket: ${process.env.GCS_BUCKET_NAME || "daithuan-dms-media"}
  🌐 GCP Project:   ${process.env.GCP_PROJECT_ID || "daithuan-dms"}
  🔀 Dynamic Multi-Bucket Switcher: Enabled
  `);
});
