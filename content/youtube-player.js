// YouTube's player API is available in the page's JavaScript world.
document.addEventListener("ycl:request-player", ({ detail: videoId }) => {
  if (!videoId) return;

  const player = document.getElementById("movie_player");
  let current;
  try {
    current = player?.getPlayerResponse?.();
  } catch {
    // The player can be replaced during navigation.
  }
  const response = [current, window.ytInitialPlayerResponse]
    .find((candidate) => candidate?.videoDetails?.videoId === videoId);
  if (!response) return;

  const { videoDetails, microformat, playabilityStatus } = response;
  const broadcast = microformat?.playerMicroformatRenderer?.liveBroadcastDetails;
  let kind = "normal";
  if (videoDetails.isLive === true || broadcast?.isLiveNow === true) {
    kind = "live";
  } else if (broadcast?.endTimestamp) {
    kind = "replay";
  } else if (videoDetails.isUpcoming === true ||
    playabilityStatus?.status === "LIVE_STREAM_OFFLINE") {
    kind = "upcoming";
  } else if (videoDetails.isLiveContent === true) {
    kind = "broadcast";
  }

  document.dispatchEvent(new CustomEvent("ycl:player", {
    detail: JSON.stringify({ videoId, kind }),
  }));
});
