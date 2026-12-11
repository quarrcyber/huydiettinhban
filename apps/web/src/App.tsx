import { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { FxOverlay, Toasts } from './components/ui';
import { Home } from './screens/Home';
import { RoomScreen } from './screens/RoomScreen';
import { parseRoute, useGame } from './store';

export function App() {
  const route = useGame((s) => s.route);

  useEffect(() => {
    const onPop = () => useGame.setState({ route: parseRoute(window.location.pathname) });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {route.name === 'home' ? <Home /> : <RoomScreen key={route.code} code={route.code} />}
      <Toasts />
      <FxOverlay />
    </MotionConfig>
  );
}
