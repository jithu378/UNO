const AVATAR_FILES = [
  '639ce48f-1b48-4a00-9cf4-2835497f54d3.png',
  '69c5b05a-e505-456a-be23-65c59204a29a.png',
  '7393e21d-573e-4044-a49b-4aa02cefc592.png',
  '7eb23475-1781-443d-b2c7-4e7fe36a1fe5.png',
  '852d0c7c-ab66-4435-a30c-dd1474c9b183.png',
  '9d37a64e-0b18-4734-bbb4-3eba3645cf7f.png',
  'a95722bd-9b2e-4b53-a6a4-cd512c46f60f.png',
  'bee45d6b-f719-4cc2-b521-9f0933fe0efc.png',
  'c45a1af2-abb6-4807-aae1-33e532375d0c.png',
  'd93720b9-a853-4457-8cef-0403caf244b1.png',
  'e16d7630-e6b2-4119-a484-af5e3be58e3d.png',
  'e961445e-2798-4042-8db5-50deab7a49ae.png',
];

export const PROFILE_AVATARS = AVATAR_FILES.map((file, index) => ({
  id: file,
  src: `/assets/profile/${file}`,
  label: `Avatar ${index + 1}`,
}));

export function getProfileAvatarUrl(avatarId) {
  return PROFILE_AVATARS.find(avatar => avatar.id === avatarId)?.src ?? null;
}
