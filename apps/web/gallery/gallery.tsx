import { toCssVariables } from '@blueprint/client';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '../app/globals.css';
import './gallery.css';
import { SCENES } from './scenes';

const query = new URLSearchParams(window.location.search);
const scene = query.get('scene');
const theme = query.get('theme') === 'dark' ? 'dark' : 'light';

const style = document.createElement('style');
style.textContent = `:root{color-scheme:${theme};${toCssVariables(theme)}}`;
document.head.append(style);
document.documentElement.style.fontSize = `${Number(query.get('text') ?? 1) * 100}%`;

const WIDTHS = {
  휴대폰: [390, 800],
  '작은 휴대폰': [320, 640],
  태블릿: [768, 1000],
  컴퓨터: [1280, 800],
} as const;

function Gallery() {
  const [name, setName] = useState(window.location.hash.slice(1) || 'parts');
  const [dark, setDark] = useState(false);
  const [text, setText] = useState(1);
  const [width, setWidth] = useState<keyof typeof WIDTHS>('휴대폰');
  const [w, h] = WIDTHS[width];
  return (
    <>
      <nav className="g-side">
        <label>
          <input type="checkbox" checked={dark} onChange={() => setDark(!dark)} /> 어두운 모양
        </label>
        <label>
          글자 크기
          <select value={text} onChange={(event) => setText(Number(event.target.value))}>
            {[1, 1.3, 1.5, 2].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          너비
          <select
            value={width}
            onChange={(event) => setWidth(event.target.value as keyof typeof WIDTHS)}
          >
            {Object.keys(WIDTHS).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        {Object.entries(SCENES).map(([key, { title }]) => (
          <a
            key={key}
            href={`#${key}`}
            aria-current={key === name || undefined}
            onClick={() => setName(key)}
          >
            {title}
          </a>
        ))}
      </nav>
      <div className="g-stage">
        <iframe
          title={name}
          width={w}
          height={h}
          src={`?scene=${name}&theme=${dark ? 'dark' : 'light'}&text=${text}`}
        />
      </div>
    </>
  );
}

const Scene = scene ? SCENES[scene]?.Page : undefined;
createRoot(document.getElementById('root')!).render(Scene ? <Scene /> : <Gallery />);
