/** Central route registry so links and the router never drift apart. */
export const paths = {
  login: {
    path: '/login',
    getHref: (redirectTo?: string | null) =>
      `/login${redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : ''}`,
  },
  videos: {
    path: '/',
    getHref: () => '/',
  },
  video: {
    path: '/videos/:videoId',
    getHref: (videoId: string, options: { query?: string; at?: number } = {}) => {
      const params = new URLSearchParams();
      if (options.query) params.set('q', options.query);
      if (options.at !== undefined) params.set('t', String(options.at));
      const search = params.toString();
      return `/videos/${videoId}${search ? `?${search}` : ''}`;
    },
  },
} as const;
