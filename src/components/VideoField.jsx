import { useEffect, useRef, useState } from 'react';
import { Video, X } from 'lucide-react';

let readyInfo = null; // { ready, maxMb, maxSeconds } – asked once per visit
const getReady = () => (readyInfo ||= fetch('/api/fans/video/ready').then((r) => r.json()).catch(() => ({ ready: false })));

const lengthOf = (file) => new Promise((resolve) => {
  const v = document.createElement('video');
  v.preload = 'metadata';
  v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); resolve(v.duration || 0); };
  v.onerror = () => resolve(0);
  v.src = URL.createObjectURL(file);
});

/** "Video" button for post composers. The file goes straight from the phone to video storage
 *  (Vercel Blob); the post only keeps its link. Hidden until video storage is switched on. */
export default function VideoField({ value, onChange, onBusy, onError, variant = 'icon' }) {
  const [info, setInfo] = useState(null);
  const [pct, setPct] = useState(null);
  const input = useRef();
  useEffect(() => { getReady().then(setInfo); }, []);
  useEffect(() => { onBusy?.(pct !== null); }, [pct]);
  if (!info?.ready) return null;

  const pick = async (file) => {
    if (!file) return;
    onError?.('');
    if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) return onError?.('Use an MP4, WebM or MOV video');
    if (file.size > info.maxMb * 1024 * 1024) return onError?.(`Videos can be up to ${info.maxMb} MB`);
    const secs = await lengthOf(file);
    if (secs > info.maxSeconds + 1) return onError?.(`Videos can be up to ${info.maxSeconds} seconds`);
    let token = '';
    try { token = JSON.parse(localStorage.getItem('starloop:session'))?.token || ''; } catch { /* signed out */ }
    if (!token) return onError?.('Sign in to post videos');
    setPct(0);
    try {
      const { upload } = await import('@vercel/blob/client');
      const name = `videos/${Date.now().toString(36)}.${file.type === 'video/quicktime' ? 'mov' : file.type.split('/')[1]}`;
      const blob = await upload(name, file, { access: 'public', handleUploadUrl: '/api/fans/video/upload', clientPayload: token, onUploadProgress: (p) => setPct(Math.round(p.percentage)) });
      onChange(blob.url);
    } catch (e) {
      onError?.(e.message || 'Upload failed. Try again');
    } finally {
      setPct(null);
    }
  };

  return (
    <>
      {value ? (
        <span className="video-preview"><video src={value} controls playsInline preload="metadata" /><button type="button" onClick={() => onChange(null)} aria-label="Remove video"><X size={14} /></button></span>
      ) : pct !== null ? (
        <span className="video-progress"><i style={{ width: `${pct}%` }} /><small>Uploading video… {pct}%</small></span>
      ) : (
        <button type="button" className={variant === 'big' ? 'new-drop new-drop--video' : 'sheet__icon'} onClick={() => input.current.click()}>
          <Video size={variant === 'big' ? 24 : 18} /> {variant === 'big' ? <><b>Add a video</b><small>Up to {info.maxSeconds} s · MP4, WebM or MOV</small></> : 'Video'}
        </button>
      )}
      <input ref={input} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; pick(f); }} />
    </>
  );
}
