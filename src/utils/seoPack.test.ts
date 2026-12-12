import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TELL_THEM_STUDIO_TAG,
  addHashtag,
  clearAllHashtags,
  formatCaptionAndTags,
  generateSeoCaptionPack,
  normalizeHashtag,
  removeHashtag,
} from './seoPack';

test('generateSeoCaptionPack builds 5 tailored tags with #TellThemStudio strictly at slot #5', () => {
  const restaurant = generateSeoCaptionPack({
    title: 'Bistro Lumen',
    scriptOrPrompt: 'Wood-fired sourdough pizza, heirloom salads, and natural wines in Portland.',
    genreOrPreset: 'Restaurant / Local Business Walkthrough',
    workspace: 'pitch',
    platform: 'youtube',
    durationLabel: '60s',
    hasMergedVideo: true,
  });

  assert.equal(restaurant.tags.length, 5);
  assert.equal(restaurant.tags[0], '#LocalRestaurant');
  assert.equal(restaurant.tags[1], '#BrandStory');
  assert.equal(restaurant.tags[3], '#Shorts');
  assert.equal(restaurant.tags[4], TELL_THEM_STUDIO_TAG);
  assert.equal(restaurant.watermarkFree, true);
  assert.equal(new Set(restaurant.tags.map((t) => t.toLowerCase())).size, 5);

  const saas = generateSeoCaptionPack({
    title: 'PulseDeck AI Ops',
    scriptOrPrompt: 'Cut incident triage time in half with automated SaaS runbooks and live Slack alerts.',
    genreOrPreset: '2-Host Podcast-Style Product Breakdown',
    workspace: 'pitch',
    platform: 'tiktok',
    durationLabel: '45s',
  });
  assert.equal(saas.tags[0], '#SaaSLaunch');
  assert.equal(saas.tags[1], '#PodcastBreakdown');
  assert.equal(saas.tags[3], '#TikTokMarketing');
  assert.equal(saas.tags[4], '#TellThemStudio');

  const worship = generateSeoCaptionPack({
    title: 'Morning Grace Anthem',
    scriptOrPrompt: 'Uplifting Sunday worship praise chorus with warm acoustic guitars.',
    genreOrPreset: 'Acoustic',
    workspace: 'music',
    platform: 'instagram',
    durationLabel: '30s',
  });
  assert.equal(worship.tags[0], '#WorshipMusic');
  assert.equal(worship.tags[1], '#OriginalSound');
  assert.equal(worship.tags[3], '#InstagramReels');
  assert.equal(worship.tags[4], '#TellThemStudio');
});

test('hashtag chip editing supports remove, add with normalization/dedup, and Clear All Tags for embeds', () => {
  assert.equal(normalizeHashtag('local bakery'), '#LocalBakery');
  assert.equal(normalizeHashtag('###app-demo!'), '#AppDemo');
  assert.equal(normalizeHashtag('   '), null);

  let tags = ['#LocalRestaurant', '#BrandStory', '#BistroLumenPromo', '#Shorts', '#TellThemStudio'];
  tags = removeHashtag(tags, 4);
  assert.equal(tags.length, 4);
  assert.ok(!tags.includes('#TellThemStudio'));

  tags = addHashtag(tags, 'portland foodie');
  assert.equal(tags[4], '#PortlandFoodie');

  // Case-insensitive dedup
  assert.equal(addHashtag(tags, '#LOCALRESTAURANT').length, 5);

  // Clear All Tags leaves caption clean for website embed
  const cleared = clearAllHashtags();
  assert.deepEqual(cleared, []);
  assert.equal(formatCaptionAndTags('Clean embed copy', cleared), 'Clean embed copy');
  assert.equal(
    formatCaptionAndTags('Short hook', ['#SaaSLaunch', '#TellThemStudio']),
    'Short hook\n\n#SaaSLaunch #TellThemStudio'
  );
});
