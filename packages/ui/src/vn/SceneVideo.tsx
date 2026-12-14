import { useEffect, useLayoutEffect, useRef, useState } from "react";
import cueData from "./sceneVideoCues.json";

export const SCENE_VIDEO_CUES: Readonly<Record<string, readonly number[] | undefined>> = cueData;

function embeddedVideo(encoded: string): string {
	const decoded = atob(encoded);
	const bytes = new Uint8Array(decoded.length);
	for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
	return URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
}

/** Resolve media only when its scene opens. The single-file build supplies a local blob. */
export function useSceneVideo(id: string | null): string | null {
	const [source, setSource] = useState<{ id: string; url: string } | null>(null);
	useEffect(() => {
		if (!id) return;
		if (!document.documentElement.hasAttribute("data-offline")) {
			setSource({ id, url: `./scenes/${id}.mp4` });
			return;
		}
		const encoded = document.getElementById(`scene-video-${id}`)?.textContent;
		if (!encoded) return;
		const url = embeddedVideo(encoded);
		setSource({ id, url });
		return () => URL.revokeObjectURL(url);
	}, [id]);
	return source?.id === id ? source.url : null;
}

export function SceneVideo({ src, start, end, volume, muted, onError }: {
	src: string;
	start: number;
	end: number;
	volume: number;
	muted: boolean;
	onError: () => void;
}) {
	const ref = useRef<HTMLVideoElement>(null);
	const [started, setStarted] = useState(false);
	const [blocked, setBlocked] = useState(false);

	useLayoutEffect(() => {
		if (ref.current) ref.current.volume = volume;
	}, [volume]);
	useLayoutEffect(() => {
		const video = ref.current;
		if (!video) return;
		let active = true;
		let frame: number | undefined;
		// Stop on the last frame of the cue. The fragment is also a native stop
		// point for browsers without frame callbacks and for background tabs.
		const hold = (_now: number, { mediaTime }: VideoFrameCallbackMetadata) => {
			if (mediaTime >= end - 0.035) video.pause();
			else frame = video.requestVideoFrameCallback(hold);
		};
		if (video.requestVideoFrameCallback) frame = video.requestVideoFrameCallback(hold);
		void video.play().catch((error: DOMException) => {
			if (active && error.name === "NotAllowedError") setBlocked(true);
		});
		return () => {
			active = false;
			video.pause();
			if (frame !== undefined) video.cancelVideoFrameCallback(frame);
		};
	}, [end]);

	return (
		<div className="vn-video-space">
			<video
				ref={ref}
				className="vn-video"
				hidden={!started}
				src={`${src}#t=${start},${end}`}
				preload="metadata"
				playsInline
				muted={muted}
				onPlaying={() => { setStarted(true); setBlocked(false); }}
				onError={onError}
			/>
			{blocked && <button type="button" className="ui-btn vn-play-video" onClick={(event) => {
				event.stopPropagation();
				void ref.current?.play().catch(onError);
			}}>Play video</button>}
		</div>
	);
}
