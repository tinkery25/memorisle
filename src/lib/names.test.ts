import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanDisplayName, firstNameFor, greetingFor, initialsFor } from './names.ts';

test('initialsFor uses first and last initials for a full name', () => {
  assert.equal(initialsFor('Ada Nwosu'), 'AN');
  assert.equal(initialsFor('  ada   bello  '), 'AB');
});

test('initialsFor uses the first letter for a single name', () => {
  assert.equal(initialsFor('Ada'), 'A');
  assert.equal(initialsFor('A'), 'A');
});

test('initialsFor falls back to an email local part', () => {
  assert.equal(initialsFor('tribal.chief@example.com'), 'TC');
  assert.equal(initialsFor(''), '');
  assert.equal(initialsFor(null), '');
});

test('firstNameFor returns the first word', () => {
  assert.equal(firstNameFor('Ada Nwosu'), 'Ada');
  assert.equal(firstNameFor(''), '');
});

test('greetingFor changes with the hour', () => {
  assert.equal(greetingFor(new Date('2026-12-08T07:00:00')), 'Good morning');
  assert.equal(greetingFor(new Date('2026-12-08T13:00:00')), 'Good afternoon');
  assert.equal(greetingFor(new Date('2026-12-08T20:00:00')), 'Good evening');
});

test('cleanDisplayName collapses whitespace and enforces the limit', () => {
  assert.equal(cleanDisplayName('  Ada   Nwosu '), 'Ada Nwosu');
  assert.equal(cleanDisplayName('a'.repeat(60)).length, 40);
});
