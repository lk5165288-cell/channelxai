const axios = require('axios');

const YOUTUBE_API_KEY = (process.env.YOUTUBE_API_KEY || "").trim();

exports.handler = async (event, context) => {
  const { query } = event.queryStringParameters || {};

  if (!query) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "Query parameter is required" }),
    };
  }

  if (!YOUTUBE_API_KEY) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "YouTube API Key not configured on Netlify" }),
    };
  }

  try {
    let channelId = "";
    const cleanQuery = query.trim();
    
    // Resolve Channel ID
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
        params: { part: "id", forHandle: handle, key: YOUTUBE_API_KEY },
      });
      if (resp.data.items && resp.data.items.length > 0) {
        channelId = resp.data.items[0].id;
      }
    } else if (cleanQuery.includes("youtube.com/channel/")) {
      const match = cleanQuery.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/);
      if (match) channelId = match[1];
    } else {
       const searchResp = await axios.get(`https://www.googleapis.com/youtube/v3/search`, {
         params: { part: "snippet", q: cleanQuery, type: "channel", maxResults: 1, key: YOUTUBE_API_KEY }
       });
       if (searchResp.data.items && searchResp.data.items.length > 0) {
         channelId = searchResp.data.items[0].snippet.channelId || searchResp.data.items[0].id.channelId;
       }
    }

    if (!channelId) {
      return { statusCode: 404, body: JSON.stringify({ error: "Channel not found" }) };
    }

    // Fetch Channel Info
    const channelResp = await axios.get(`https://www.googleapis.com/youtube/v3/channels`, {
      params: { part: "snippet,contentDetails,statistics,brandingSettings", id: channelId, key: YOUTUBE_API_KEY }
    });

    const channel = channelResp.data.items[0];

    // Fetch Recent Videos
    const videosResp = await axios.get(`https://www.googleapis.com/youtube/v3/search`, {
      params: { part: "snippet", channelId: channelId, order: "date", type: "video", maxResults: 12, key: YOUTUBE_API_KEY }
    });

    const videos = (videosResp.data.items || []).map((item) => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      publishedAt: item.snippet.publishedAt,
      thumbnails: item.snippet.thumbnails,
    })).filter((v) => v.id);

    const videoIds = videos.map((v) => v.id).join(",");
    let videoStatsMap = {};
    if (videoIds) {
      const statsResp = await axios.get(`https://www.googleapis.com/youtube/v3/videos`, {
        params: { part: "statistics", id: videoIds, key: YOUTUBE_API_KEY }
      });
      statsResp.data.items.forEach((item) => {
        videoStatsMap[item.id] = item.statistics;
      });
    }

    const enrichedVideos = videos.map((v) => ({
      ...v,
      viewCount: videoStatsMap[v.id]?.viewCount || "0",
      likeCount: videoStatsMap[v.id]?.likeCount || "0",
    }));

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: channel.id,
        title: channel.snippet.title,
        description: channel.snippet.description,
        customUrl: channel.snippet.customUrl,
        publishedAt: channel.snippet.publishedAt,
        thumbnails: channel.snippet.thumbnails,
        statistics: channel.statistics,
        brandingSettings: channel.brandingSettings,
        recentVideos: enrichedVideos,
      }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    };
  }
};
