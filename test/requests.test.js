import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { readJson, ROOT, sourceIds } from "./support.js";

const SPOTIFY_READS = [
  "accountAttributes", "areEntitiesInLibrary", "canvas", "centralisedStatePlayerOptions", "decorateContextTracks", "editablePlaylists",
  "feedBaselineLookup", "fetchEntitiesForRecentlyPlayed", "fetchExtractedColors", "fetchLibraryTracks", "fetchPlaylist",
  "fetchPlaylistContents", "fetchPlaylistMetadata", "getAlbum", "getDynamicColorsByUris", "getTrack", "home",
  "internalLinkRecommenderTrack", "isCurated", "isFollowingUsers", "libraryV3", "npvV2TrackSupplementalSections",
  "playlistPermissions", "profileAttributes", "queryAlbumMerch", "queryWhatsNewFeed", "recentSearches", "searchDesktop",
  "searchTopResultsList", "searchTracks", "similarAlbumsBasedOnThisTrack",
];

const DECIDED = {
  // Gmail reads through i/bv and i/fd. Off: i/s, which carries writes too, and telemetry (play.google.com/log,
  // logstreamz, jserror). It may rotate its cookies during a read, that one request only.
  gmail: [
    { method: "POST", origin: "https://mail.google.com", path: "/sync/u/*/i/bv" },
    { method: "POST", origin: "https://mail.google.com", path: "/sync/u/*/i/fd" },
    { method: "POST", origin: "https://accounts.google.com", path: "/RotateCookies" },
  ],
  // X reads its timeline through HomeTimeline, on api.x.com. Off: every other GraphQL call
  // (CreateTweet and the other write-named ones) and telemetry (jot, csp_report).
  x: [{ method: "POST", origin: "https://api.x.com", path: "/graphql/*/HomeTimeline" }],
  // WhatsApp's chats come over its socket (source.sockets). Off: /ajax/bz (logging) and /graphql/, whose bodies are not
  // matched and may carry anything.
  whatsapp: [],
  // Reddit's old pages read with GET alone.
  reddit: [],
  // GitHub's pull requests, issues and notifications pages read with GET alone; off: its telemetry
  // (collector.github.com).
  github: [],
  // Search Console's reports come with the page; their batchexecute calls, its telemetry and its surveys stay off, and
  // the reports draw without them.
  "search-console": [],
  // Discord's channels and messages come over its gateway socket (source.sockets) and GET /api/v9. Off: /api/v9/science
  // (telemetry), Cloudflare's challenge reports and the billing offers; the pages draw without them.
  discord: [],
  // Telegram Web K reads over its own socket (source.sockets). Off: the HTTP fallback (apiw1 on its regional hosts),
  // whose bodies carry any call.
  telegram: [],
  // Spotify's web player reads every list through one GraphQL address, told apart by the body's operationName,
  // and gets its client token. Off: every other operation (the write-named ones too), the event
  // and error reports (gabo-receiver-service, sentry) and device registration.
  spotify: [
    { method: "POST", origin: "https://clienttoken.spotify.com", path: "/v1/clienttoken" },
    ...SPOTIFY_READS.map((operationName) => ({ method: "POST", origin: "https://api-partner.spotify.com", path: "/pathfinder/v2/query", json: { operationName } })),
  ],
};

const source = (id) => readJson(path.join(ROOT, "sources", id), "source.json");

test("every signed-in source's request list is as decided, and nothing more", () => {
  const held = sourceIds().filter((id) => {
    const s = source(id);
    return (s.kind !== "open" && s.kind !== "imap") || s.requests !== undefined;
  });
  assert.deepEqual(held, Object.keys(DECIDED).sort(), "each source with an account or a request list has its list here");
  for (const [id, requests] of Object.entries(DECIDED)) assert.deepEqual(source(id).requests ?? [], requests, id);
});
