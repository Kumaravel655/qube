export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function shortSha(sha?: string | null): string {
  if (!sha) {
    return "-";
  }
  return sha.slice(0, 7);
}

export function formatDuration(start?: string | null, end?: string | null): string {
  if (!start || !end) {
    return "-";
  }

  const startTs = Date.parse(start);
  const endTs = Date.parse(end);
  if (Number.isNaN(startTs) || Number.isNaN(endTs)) {
    return "-";
  }

  const diff = Math.max(0, Math.floor((endTs - startTs) / 1000));
  const minutes = Math.floor(diff / 60);
  const seconds = diff % 60;
  return `${minutes}m ${seconds}s`;
}

export function formatDate(value?: string | null): string {
  if (!value) {
    return "-";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return date.toLocaleString();
}

export function formatRelativeDate(value?: string | null): string {
  if (!value) {
    return "-";
  }

  const now = Date.now();
  const target = Date.parse(value);
  if (Number.isNaN(target)) {
    return "-";
  }

  const diffSeconds = Math.floor((now - target) / 1000);
  if (diffSeconds < 0) {
    return "just now";
  }

  if (diffSeconds < 60) {
    return `${diffSeconds}s ago`;
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function truncate(value: string | null | undefined, max = 60): string {
  if (!value) {
    return "-";
  }
  if (value.length <= max) {
    return value;
  }
  return `${value.slice(0, Math.max(1, max - 3))}...`;
}
