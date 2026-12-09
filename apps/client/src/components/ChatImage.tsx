import { useProtectedImage } from "../hooks/useProtectedImage";

export function ChatImage({ className, path, name, onLoad }: { className: string; path: string; name: string; onLoad?: () => void }) {
  const { url } = useProtectedImage(path);
  return <a className={className} href={url} target="_blank" rel="noreferrer" aria-label={`Open ${name}`}>
    {url && <img src={url} alt={name} loading="lazy" crossOrigin="use-credentials" onLoad={onLoad} />}
  </a>;
}
