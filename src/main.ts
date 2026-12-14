import './styles.css';
import { App } from './app';
import { charts, christmasFood, countries, spotifyTrackIds } from './data';
import { countryShapes } from './data/shapes';
import { byId } from './ui/dom';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

if (supportsWebGL()) {
  new App({
    countries,
    shapes: countryShapes(countries),
    charts,
    food: christmasFood,
    spotifyTrackIds,
    sceneContainer: byId('scene'),
  }).start();
} else {
  const message = document.createElement('p');
  message.className = 'fatal';
  message.textContent = 'Tu navegador no soporta WebGL, que hace falta para ver el globo en 3D.';
  document.body.replaceChildren(message);
}
