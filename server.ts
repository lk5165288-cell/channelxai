import dotenv from "dotenv";
dotenv.config();

import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import axios from "axios";
import cors from "cors";

const app = express();
const PORT = 3000;
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY?.trim();

console.log('API Key Status:', {
  hasYoutubeKey: !!YOUTUBE_API_KEY,
  nodeEnv: process.env.NODE_ENV
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Middlewares for logging
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

// API Routes
app.get("/api/youtube/channel", async (req, res) => {
  const { query } = req.query;
  
  if (!query || typeof query !== "string") {
    return res.status(400).json({ error: "Query parameter is required" });
  }

  if (!YOUTUBE_API_KEY) {
    console.error("YOUTUBE_API_KEY is missing from environment variables");
    return res.status(500).json({ error: "YouTube API Key not configured in Secrets" });
  }

  try {
    let channelId = "";

    // 1. Resolve Channel ID
    const cleanQuery = query.trim();
    
    if (cleanQuery.startsWith("UC") && cleanQuery.length > 20) {
      channelId = cleanQuery;
    } else if (cleanQuery.startsWith("@") || cleanQuery.includes("youtube.com/@")) {
      let handle = "";
      if (cleanQuery.includes("youtube.com/@")) {
         handle = "@" + cleanQuery.split("@")[1].split("/")[0].split("?")[0];
      } else {
         handle = cleanQuery.startsWith("@") ? cleanQuery : "@" + cleanQuery;
      }
      
      const resp = await axios.get(`https://www.googleapis.com/youtube/v3/channels`, {
        params: {
          part: "id",
          forHandle: handle,
          key: YOUTUBE_API_KEY,
        },
      });
      if (resp.data.items && resp.data.items.length > 0) {
        channelId = resp.data.items[0].id;
      }
    } else if (cleanQuery.includes("youtube.com/channel/")) {
      const match = cleanQuery.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/);
      if (match) channelId = match[1];
    } else {
       // Search for channel name
       const searchResp = await axios.get(`https://www.googleapis.com/youtube/v3/search`, {
         params: {
           part: "snippet",
           q: cleanQuery,
           type: "channel",
           maxResults: 1,
           key: YOUTUBE_API_KEY,
         }
       });
       if (searchResp.data.items && searchResp.data.items.length > 0) {
         channelId = searchResp.data.items[0].snippet.channelId || searchResp.data.items[0].id.channelId;
       }
    }

    if (!channelId) {
      return res.status(404).json({ error: "Could not find a YouTube channel matching that input." });
    }

    // 2. Fetch Channel Info
    const channelResp = await axios.get(`https://www.googleapis.com/youtube/v3/channels`, {
      params: {
        part: "snippet,contentDetails,statistics,brandingSettings",
        id: channelId,
        key: YOUTUBE_API_KEY,
      }
    });

    if (!channelResp.data.items || channelResp.data.items.length === 0) {
      return res.status(404).json({ error: "Channel details not found on YouTube" });
    }

    const channel = channelResp.data.items[0];

    // 3. Fetch Recent Videos
    const videosResp = await axios.get(`https://www.googleapis.com/youtube/v3/search`, {
      params: {
        part: "snippet",
        channelId: channelId,
        order: "date",
        type: "video",
        maxResults: 12,
        key: YOUTUBE_API_KEY,
      }
    });

    const videos = (videosResp.data.items || []).map((item: any) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      publishedAt: item.snippet.publishedAt,
      thumbnails: item.snippet.thumbnails,
    })).filter((v: any) => v.id);

    const videoIds = videos.map((v: any) => v.id).join(",");
    let videoStatsMap: Record<string, any> = {};
    if (videoIds) {
      const statsResp = await axios.get(`https://www.googleapis.com/youtube/v3/videos`, {
        params: {
          part: "statistics",
          id: videoIds,
          key: YOUTUBE_API_KEY,
        }
      });
      statsResp.data.items.forEach((item: any) => {
        videoStatsMap[item.id] = item.statistics;
      });
    }

    const enrichedVideos = videos.map((v: any) => ({
      ...v,
      viewCount: videoStatsMap[v.id]?.viewCount || "0",
      likeCount: videoStatsMap[v.id]?.likeCount || "0",
    }));

    res.json({
      id: channel.id,
      title: channel.snippet.title,
      description: channel.snippet.description,
      customUrl: channel.snippet.customUrl,
      publishedAt: channel.snippet.publishedAt,
      thumbnails: channel.snippet.thumbnails,
      statistics: channel.statistics,
      brandingSettings: channel.brandingSettings,
      recentVideos: enrichedVideos,
    });

  } catch (error: any) {
    const apiError = error?.response?.data?.error || error.message;
    res.status(500).json({ error: `YouTube API Error: ${typeof apiError === 'string' ? apiError : JSON.stringify(apiError)}` });
  }
});

// AI endpoints
app.get("/api/health", (req, res) => {
  res.json({ 
    status: "ok", 
    hasYoutubeKey: !!YOUTUBE_API_KEY,
    nodeEnv: process.env.NODE_ENV
  });
});

async function startServer() {
  console.log(`Starting server in ${process.env.NODE_ENV || 'development'} mode`);
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
      root: process.cwd(),
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

