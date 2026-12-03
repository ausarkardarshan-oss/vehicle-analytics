import { env } from "../config/env.js";

export function createStreamService(config = env.mediamtx, fetchImpl = fetch) {
  return {
    async getStreamStatus() {
      const url = `${config.apiUrl.replace(/\/$/, "")}/v3/paths/get/${encodeURIComponent(
        config.streamPath
      )}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);

      try {
        const res = await fetchImpl(url, { signal: controller.signal });
        if (!res.ok) {
          return {
            path: config.streamPath,
            serverReachable: true,
            online: false,
            ready: false,
            bytesReceived: 0,
            readerCount: 0,
            rtspUrl: config.rtspUrl,
            hlsUrl: config.hlsUrl,
            statusMessage: `MediaMTX returned HTTP ${res.status}`,
          };
        }

        const data = await res.json();
        let annotatedReady = false;
        try {
          const annUrl = `${config.apiUrl.replace(/\/$/, "")}/v3/paths/get/traffic_annotated`;
          const annRes = await fetchImpl(annUrl, { signal: controller.signal });
          if (annRes.ok) {
            const annData = await annRes.json();
            annotatedReady = Boolean(annData.ready);
          }
        } catch {
          annotatedReady = false;
        }

        return {
          path: data.name || config.streamPath,
          serverReachable: true,
          online: Boolean(data.online),
          ready: Boolean(data.ready),
          annotatedReady,
          bytesReceived: Number(data.bytesReceived ?? 0),
          readerCount: Number(data.readerCount ?? 0),
          tracks: data.tracks2 || [],
          rtspUrl: config.rtspUrl,
          hlsUrl: config.hlsUrl,
          statusMessage: data.ready ? "Live stream active" : "Stream server up; waiting for publisher",
        };
      } catch (err) {
        return {
          path: config.streamPath,
          serverReachable: false,
          online: false,
          ready: false,
          bytesReceived: 0,
          readerCount: 0,
          rtspUrl: config.rtspUrl,
          hlsUrl: config.hlsUrl,
          statusMessage: err.name === "AbortError" ? "MediaMTX API timeout" : "MediaMTX unreachable",
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
