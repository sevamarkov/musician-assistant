type ArtistAvatarProps = {
  artistName: string
  avatarUrl?: string | null
  size?: string
  clickable?: boolean
  onClick?: () => void
  disabled?: boolean
}

export default function ArtistAvatar({
  artistName,
  avatarUrl,
  size = "min(180px, 40vw)",
  clickable = false,
  onClick,
  disabled = false,
}: ArtistAvatarProps) {
  const sharedStyle = {
    width: size,
    height: size,
    aspectRatio: "1 / 1",
    flexShrink: 0,
    borderRadius: "50%",
    border: "1px solid #ddd",
    overflow: "hidden" as const,
    background: "#f4f4f4",
    display: "block",
  }

  const content = avatarUrl ? (
    <img
      src={avatarUrl}
      alt={`${artistName} avatar`}
      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
    />
  ) : (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "2.2rem",
        color: "#666",
      }}
    >
      &#128100;
    </div>
  )

  if (!clickable) {
    return <div style={sharedStyle}>{content}</div>
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        ...sharedStyle,
        cursor: disabled ? "default" : "pointer",
        padding: 0,
      }}
      aria-label="Upload avatar"
    >
      {content}
    </button>
  )
}
