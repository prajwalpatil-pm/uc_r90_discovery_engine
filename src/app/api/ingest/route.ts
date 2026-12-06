import { NextRequest, NextResponse } from "next/server";
import gplay from "google-play-scraper";
import { RawDocument } from "@/lib/types";
import { stratifyDocuments } from "@/lib/biasAndScoring";
import { SEED_DOCUMENTS } from "@/lib/demoData";

export const maxDuration = 60;

function makeId(prefix: string, text: string): string {
  let hash = 0;
  for (let i = 0; i < Math.min(text.length, 120); i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return `${prefix}_${Math.abs(hash).toString(36)}`;
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const {
    usePlay = true,
    useAppStore = true,
    useReddit = true,
    youtubeVideoIds = "",
    youtubeApiKey = "",
    uploadedDocs = [],
    maxPerChannel = 20,
  } = body;

  const collected: RawDocument[] = [...(uploadedDocs as RawDocument[])];
  const logs: string[] = [];

  if (useAppStore) {
    try {
      const res = await fetch(
        "https://itunes.apple.com/in/rss/customerreviews/page=1/id=1032480595/sortby=mostrecent/json",
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const json = await res.json();
        const entries = json?.feed?.entry || [];
        let added = 0;
        for (const e of entries) {
          const content = e?.content?.label;
          if (!content) continue;
          const title = e?.title?.label || "";
          const rating = parseInt(e?.["im:rating"]?.label || "3", 10);
          const text = `${title}. ${content}`.trim();
          if (text.length < 25) continue;
          collected.push({
            doc_id: makeId("ios", text),
            source: "AppStore",
            channel_type: rating <= 2 ? "Support_Complaint" : "App_Review",
            url: "https://apps.apple.com/in/app/id1032480595",
            timestamp: (e?.updated?.label || "").slice(0, 10),
            rating,
            text,
          });
          added++;
        }
        logs.push(`AppStore: +${added}`);
      }
    } catch {
      logs.push("AppStore: skipped (network/timeout)");
    }
  }

  if (usePlay) {
    try {
      const { data } = await gplay.reviews({
        appId: "com.urbanclap.urbanclap",
        lang: "en",
        country: "in",
        sort: gplay.sort.HELPFULNESS,
        num: 40,
      });
      let added = 0;
      for (const r of data || []) {
        const text = (r.text || "").trim();
        if (text.length < 25) continue;
        collected.push({
          doc_id: makeId("ps", text),
          source: "PlayStore",
          channel_type: r.score <= 2 ? "Support_Complaint" : "App_Review",
          url: "https://play.google.com/store/apps/details?id=com.urbanclap.urbanclap",
          timestamp: (r.date || "").slice(0, 10),
          rating: r.score,
          text,
        });
        added++;
      }
      logs.push(`PlayStore: +${added}`);
    } catch {
      logs.push("PlayStore: rate-limited or unavailable");
    }
  }

  if (useReddit) {
    const subs = ["bangalore", "mumbai", "delhi", "pune", "IndianBeautyAddicts"];
    let added = 0;
    for (const sub of subs) {
      try {
        const res = await fetch(
          `https://www.reddit.com/r/${sub}/search.json?q=Urban+Company&restrict_sr=1&sort=relevance&t=year&limit=6`,
          {
            headers: { "User-Agent": "UC-R90-Discovery-App/1.0" },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (!res.ok) continue;
        const json = await res.json();
        const children = json?.data?.children || [];
        for (const c of children) {
          const d = c.data;
          const text = `${d.title || ""}\n${d.selftext || ""}`.trim();
          if (text.length < 40) continue;
          collected.push({
            doc_id: makeId("rd", text),
            source: "Reddit",
            channel_type: "Organic_Community",
            url: `https://www.reddit.com${d.permalink}`,
            timestamp: new Date((d.created_utc || 0) * 1000).toISOString().slice(0, 10),
            rating: null,
            text: text.slice(0, 2000),
            city_hint: sub,
          });
          added++;
        }
      } catch {
        // continue gracefully across subreddits
      }
    }
    logs.push(`Reddit: +${added}`);
  }

  if (youtubeVideoIds && youtubeApiKey) {
    let added = 0;
    for (const vid of String(youtubeVideoIds).split(",").map((s) => s.trim()).filter(Boolean)) {
      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${vid}&maxResults=20&key=${youtubeApiKey}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (!res.ok) continue;
        const json = await res.json();
        for (const item of json?.items || []) {
          const snip = item?.snippet?.topLevelComment?.snippet;
          const text = (snip?.textOriginal || "").trim();
          if (text.length < 25) continue;
          collected.push({
            doc_id: makeId("yt", text),
            source: "YouTube",
            channel_type: "Organic_Community",
            url: `https://www.youtube.com/watch?v=${vid}`,
            timestamp: (snip?.publishedAt || "").slice(0, 10),
            rating: null,
            text: text.slice(0, 1500),
          });
          added++;
        }
      } catch {
        // continue
      }
    }
    logs.push(`YouTube: +${added}`);
  }

  // Fallback blend if cloud IP was rate-limited on all external sources
  const finalRaw = collected.length >= 5 ? collected : [...collected, ...SEED_DOCUMENTS];
  const stratified = stratifyDocuments(finalRaw, maxPerChannel);

  return NextResponse.json({
    rawCount: finalRaw.length,
    stratifiedCount: stratified.length,
    logs,
    docs: stratified,
  });
}
