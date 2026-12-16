const CHAT = /^scherff:\/\/chat\/([A-Za-z0-9]{26})$/

export function parseChatLink(url: string): string | undefined {
  return CHAT.exec(url.trim())?.[1]
}
