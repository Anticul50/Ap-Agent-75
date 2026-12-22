/**
 * AP AGENT — ADVANCED GOOGLE ECOSERVICE (Forms, Meet, Classroom, Keep, YouTube)
 * Security Profile: Red Team Hardened · Standard: APS (Access Power Standard)
 */

export function getAdvancedGoogleScopes(): string[] {
  return [
    "https://www.googleapis.com/auth/forms.body",
    "https://www.googleapis.com/auth/forms.responses.readonly",
    "https://www.googleapis.com/auth/classroom.courses.readonly",
  ];
}

/**
 * Fetches Google Classroom courses.
 */
export async function listGoogleClassroomCourses(token: string): Promise<Array<{ id: string; name: string; section?: string }>> {
  try {
    const res = await fetch("https://classroom.googleapis.com/v1/courses?courseState=ACTIVE", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.courses || []).map((c: any) => ({
      id: c.id,
      name: c.name,
      section: c.section,
    }));
  } catch {
    return [];
  }
}

/**
 * Searches public YouTube videos or user playlists.
 */
export async function searchYouTubeChannels(token: string, query: string): Promise<Array<{ channelId: string; title: string; description: string }>> {
  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.items || []).map((i: any) => ({
      channelId: i.id?.channelId || "",
      title: i.snippet?.title || "",
      description: i.snippet?.description || "",
    }));
  } catch {
    return [];
  }
}
