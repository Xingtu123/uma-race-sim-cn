const gachaAvatars = import.meta.glob('../assets/competition-avatars/*.webp', {
  eager: true, query: '?inline', import: 'default',
}) as Record<string, string>;

export function gachaAvatarFor(id: string): string | undefined {
  return gachaAvatars[`../assets/competition-avatars/${id}.webp`];
}
