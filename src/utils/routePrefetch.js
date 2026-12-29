const routeLoaders = {
  '/recent': () => import('../pages/RecentResourcesPage'),
  '/search': () => import('../pages/SearchPage'),
  '/friends': () => import('../pages/FriendsPage'),
  '/chat': () => import('../pages/FriendChatPage'),
  '/notifications': () => import('../pages/NotificationsPage'),
  '/profile': () => import('../pages/ProfilePage'),
  '/host': () => import('../pages/HostPanelPage'),
  '/subject': () => import('../pages/SubjectPage'),
  '/space': () => import('../pages/SpacePage'),
};

const prefetched = new Set();

export function prefetchRoute(path) {
  if (!path) return;
  const loader = routeLoaders[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}

export function prefetchCoreRoutes(includeHost = false) {
  const paths = ['/friends', '/notifications', '/recent', '/chat', '/profile', '/search', '/space', '/subject'];
  if (includeHost) paths.push('/host');

  const run = () => {
    for (const p of paths) {
      prefetchRoute(p);
    }
  };

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    setTimeout(run, 400);
  }
}
