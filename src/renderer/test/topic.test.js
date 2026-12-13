import { describe, it, expect } from 'vitest';
import { topic, nextTitle } from '../topic';

describe('local chat titles', () => {
  it.each([
    ['Hi Meg! Could you please plan a weekend in Kyoto? I like art.', 'Weekend in Kyoto'],
    ['I’d like to talk about the new interface', 'Talk about the new interface'],
    ['How do I test src/api_client.js?', 'Test src/api_client.js'],
    ['Can you explain **cloud shadows**?\nThanks!', 'Explain cloud shadows'],
    ['Hey Meg!', 'Conversation'],
    ['https://example.org/?secret=1\n```js\nconsole.log(123)', 'Conversation'],
    ['Check this token=abcde', 'Check this'],
  ])('names %s', (text, expected) => expect(topic(text)).toBe(expected));

  it('bounds long titles and preserves non-English text', () => {
    const result = topic('庭の花 '.repeat(40));
    expect(result.length).toBeLessThanOrEqual(54);
    expect(result).toMatch(/^庭の花 .*花…$/);
  });

  it('replaces a greeting once and respects manually named threads', () => {
    expect(nextTitle({ title: 'Hi' }, 'Help me plan a walk')).toBe('Walk');
    expect(nextTitle({ title: 'Walk' }, 'A different subject')).toBe('Walk');
    expect(nextTitle({ title: 'Hi', renamed: true }, 'Plan a walk')).toBe('Hi');
    expect(nextTitle(null, 'Search my code', { label: 'Project brief' })).toBe('Project brief');
  });
});
