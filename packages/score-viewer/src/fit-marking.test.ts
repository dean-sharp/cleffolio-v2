import { expect, test } from 'vitest';
import { fitMarking, scaleAbout } from './fit-marking.ts';

const page = { left: 0, right: 300 };

test('a marking that fits is left alone', () => {
  expect(fitMarking({ left: 100, right: 300 }, page)).toEqual({ shift: 0, scale: 1 });
});

test('a marking that would fit further left is moved, not shrunk', () => {
  expect(fitMarking({ left: 100, right: 340 }, page)).toEqual({ shift: -40, scale: 1 });
});

test('a marking wider than the page is shrunk to fill it', () => {
  expect(fitMarking({ left: 100, right: 700 }, page)).toEqual({ shift: -100, scale: 0.5 });
});

test('scaleAbout keeps the point at its new place', () => {
  expect(scaleAbout({ x: 10, y: 20 }, { x: 5, y: 20 }, 0.5)).toBe(
    'translate(5 20) scale(0.5) translate(-10 -20)',
  );
});
