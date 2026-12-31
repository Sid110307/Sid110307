---
title: "Recording Field Data With No Signal"
description: "How a field-recording app saves on the phone first, sends later, survives dropped uploads and merges with the server, and the bugs that showed up on the way."
publishDate: 2026-12-31
category: Mobile Engineering
tags:
  - React Native
  - SQLite
  - Offline
  - Sync
draft: false
---

Rivers do not come with good reception. Someone standing on a bank takes photos, fills in a form and presses save, and
the phone may not reach a server for hours. The citizen-science apps I work on have to treat that as the normal case.[^localfirst]

This post covers the shape of the solution and the places it went wrong. The snippets are simplified from React Native
and SQLite code.

![A public map built from field observations](img/offline-map.webp)

## Save first, send later

The rule everything follows from: **saving never depends on the network**. The record goes into a database on the
phone, marked as not yet sent, and the screen is free. Sending is a separate job that reads whatever is still marked.[^expodb]

![A save writes to the phone first and only then considers the network](img/offline-save.svg)

```ts
const save = async (record: Record) => {
	const kept = await withKeptMedia(record);
	await writeLocal(kept, { dirty: true });

	if (!isOnline(await NetInfo.fetch())) return "offline";

	const push = pushOne(record.id);
	try {
		return (await withTimeout(push, SAVE_WAIT_MS)) ? "uploaded" : "queued";
	} catch (error) {
		if (error instanceof TimeoutError) push.catch(retryLater);
		return "queued";
	}
};
```

Two details matter. The save waits for the upload only up to a limit, so a weak connection cannot hold the screen
hostage. When the limit passes, the upload is not cancelled. It carries on, and if it fails the record is still marked.

The second is what "online" means. A phone can be connected to a network that leads nowhere[^netinfo]:

```ts
const isOnline = (state) =>
	!!state && state.isConnected === true && state.isInternetReachable !== false;
```

### Keep the photos

A photo picker often hands back a file in a cache directory, which the system may empty whenever it likes. A queued
record that points at a deleted file can never be sent. So the file is copied into the app's own storage before the row
is written, and the row points at the copy.[^expofs]

### Give the record its ID on the phone

```ts
const record = { id: randomUUID(), ...form };
```

A request can succeed on the server and lose its reply on the way back. The phone then sends it again. Because the ID
was chosen on the phone and the server writes by ID, the second attempt updates the same record instead of making
another.[^uuid][^http]

## One sync at a time

Sync is triggered by several things: the connection returning, the app coming to the front, a save finishing. Letting
those overlap means two uploads of the same record. Ignoring a trigger while busy means a record saved a moment ago
waits for the next one.[^promise]

![Triggers that arrive during a sync cause one more pass](img/offline-single-flight.svg)

```ts
private syncing: Promise<boolean> | null = null;
private syncAgain = false;

sync = () => {
	if (this.syncing) {
		this.syncAgain = true;
		return this.syncing;
	}
	this.syncing = (async () => {
		try {
			let clean = true;
			do {
				this.syncAgain = false;
				clean = await this.syncOnce();
			} while (this.syncAgain);
			return clean;
		} finally {
			this.syncing = null;
		}
	})();
	return this.syncing;
};
```

One failed record does not stop the pass. It stays marked and the loop moves to the next.

The same idea applies to each record. Pushes of one record are chained, so a second never starts while the first is in
flight:

```ts
private pushOne = (id: string) => {
	const previous = this.pushes.get(id) ?? Promise.resolve(true);
	const next = previous.catch(() => false).then(() => this.pushNow(id));
	this.pushes.set(id, next);
	return next;
};
```

## Large files on bad connections

A single request carrying a video will fail on a connection that drops every minute, and then start from zero. Large
files go up in pieces using the [tus resumable upload protocol](https://tus.io/protocols/resumable-upload).[^tus]

![A large file sent in pieces, resuming from the last stored piece](img/offline-chunks.svg)

```ts
while (offset < size) {
	const length = Math.min(CHUNK_BYTES, size - offset);
	const response = await sendPiece(offset, length, uploadLimitMs(length));

	const next = Number(response.headers.get("Upload-Offset") ?? 0);
	if (!response.ok || next <= offset) throw new Error("Upload failed");
	offset = next;
}
```

The `next <= offset` check stops a confused server from keeping the loop going forever.

Every request also has a time limit, because a request on a dead connection can wait indefinitely, and a sync that is
waiting never finishes.[^abort] The limit grows with the size of the body, assuming a very slow link:

```ts
// two minutes, plus the time the body takes at about 4 KB a second
const uploadLimitMs = (bytes: number) => 120_000 + Math.ceil(bytes / 4);
```

## Editing while it is still sending

Uploads take long enough for a person to go back and change the record. When the upload finishes, writing back "what I
sent, now clean" would silently undo the edit.

![An edit made during an upload must survive the upload finishing](img/offline-edit-race.svg)

Each record has an edit counter in memory. The push notes it at the start and checks it at the end:

```ts
const version = this.editVersion.get(id) ?? 0;

await upload(entry);

if ((this.editVersion.get(id) ?? 0) === version) {
	await writeLocal(entry, { dirty: false });
	return true;
}
// edited meanwhile: keep the newer text, swap in the uploaded photo links, stay dirty
```

## Merging what comes back

Downloading is the other half, and the easy version of it destroys unsent work. The rules fit in a small table:

![Which side wins when local and server records differ](img/offline-merge.svg)

Unsent edits win, with one exception. If a reviewer has approved the record in the meantime, the approved version is the
record, and the local edit is dropped.

There is also a trap in comparing times. The server writes a moment as `+00:00` where the phone writes `Z`. They are the
same instant and different strings, so anything that matches on the text needs to normalise it first[^rfc3339][^iso]:

```ts
const sameInstant = (value: string) => new Date(value).toISOString();
```

## What went wrong

### A draft forgot where it was taken

Saved drafts kept every answer and not the location. Finish a draft at home and the readings you took at the river were
filed at your house. The draft now keeps its location, and replaces it only with a better fix of the same spot[^haversine]:

```ts
const now = capture.current;
if (now && (!place.current || haversineMeters(place.current, now) < 100))
	place.current = now;
```

### Delete did not work without signal

Saving worked offline and deleting did not, which makes no sense to the person holding the phone. A delete now removes
the record from the phone at once and queues a note to tell the server, in one transaction so that neither can happen
alone[^sqltx]:

```ts
await db.withTransactionAsync(async () => {
	await db.runAsync(`INSERT OR REPLACE INTO pending_deletes (id) VALUES (?)`, id);
	await db.runAsync(`DELETE FROM records WHERE id = ?`, id);
});
```

A queued delete can also be refused later, if the record was approved in the meantime. That is not a failure to retry.
The note is dropped and the next download brings the record back.

### One visit, the same photo several times

One visit can produce several records that share a photo, and each one uploaded its own copy. Uploads are now keyed by
the local file, so the first one does the work and the rest wait on the same promise:

```ts
let upload = this.uploads.get(localUri);
if (!upload) {
	upload = this.uploadMedia(localUri);
	this.uploads.set(localUri, upload);
	upload.catch(() => this.uploads.delete(localUri));
}
return upload;
```

A failed upload is forgotten so that it can be tried again. This cache lives in memory, so a record sent after the app
restarts still uploads its own copy.

### Approved while being edited

A reviewer can approve a record while its author has it open. Checking the local copy is not enough, so just before
saving an edit the app asks the server, when it can, whether the record has been approved.

### The waiting list took over

After a long day out of coverage, the "waiting to send" list pushed everything else off the home screen. It now shows
the first few, problems first, with a button for the rest.

## For your first offline app

1. Write locally first, and treat sending as a background job that can run at any time.
2. Choose IDs on the device.
3. Copy files somewhere you control.
4. Give every request a time limit and every large file a way to resume.
5. Assume the user edits and deletes while you are still sending.
6. Decide which side wins before writing the download code.
7. Test with the network off, then test with it flickering, which is worse.

## Related

- [IISc Water](https://iiscwater.org), the citizen-science apps
- [Other citizen science and geospatial projects](../../projects/#citizen-science-geospatial-platforms)
- [From 40 million readings to instant charts](../fast-pv-dashboard-rollups/)

[^localfirst]: M. Kleppmann et al., "Local-first software: you own your data, in spite of the cloud", Ink & Switch. <https://www.inkandswitch.com/essay/local-first/>
[^expodb]: "SQLite", *Expo Documentation*. <https://docs.expo.dev/versions/latest/sdk/sqlite/>
[^netinfo]: *React Native NetInfo*. <https://github.com/react-native-netinfo/react-native-netinfo>
[^expofs]: "FileSystem", *Expo Documentation*. <https://docs.expo.dev/versions/latest/sdk/filesystem/>
[^uuid]: K. Davis, B. Peabody and P. Leach, *RFC 9562: Universally Unique IDentifiers (UUIDs)*. <https://www.rfc-editor.org/rfc/rfc9562>
[^http]: R. Fielding, M. Nottingham and J. Reschke, *RFC 9110: HTTP Semantics*, section 9.2.2: Idempotent Methods. <https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2>
[^promise]: "Promise", *MDN Web Docs*. <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise>
[^tus]: *tus: Resumable Upload Protocol*. <https://tus.io/protocols/resumable-upload>
[^abort]: "AbortController", *MDN Web Docs*. <https://developer.mozilla.org/en-US/docs/Web/API/AbortController>
[^rfc3339]: G. Klyne and C. Newman, *RFC 3339: Date and Time on the Internet: Timestamps*. <https://www.rfc-editor.org/rfc/rfc3339>
[^iso]: "Date.prototype.toISOString()", *MDN Web Docs*. <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/toISOString>
[^haversine]: "Haversine formula", *Wikipedia*. <https://en.wikipedia.org/wiki/Haversine_formula>
[^sqltx]: "Transaction", *SQLite Documentation*. <https://www.sqlite.org/lang_transaction.html>
