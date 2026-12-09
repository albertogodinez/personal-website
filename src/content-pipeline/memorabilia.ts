export const memorabilia = {
  totk: {
    sha256: '926b3bb7a393d01c5589d88331ec7206fd705578db3e2c0c23923212572ee9a9',
    type: 'image/png',
  },
  aj_cement_3_qx9fs8: {
    sha256: 'b408ab063f7a1b237996b3d6e7448200f37a8944f65bf9e25a531abd398c62b5',
    type: 'image/avif',
  },
  mizuno: {
    sha256: 'ff1af11b4863b7fb9874d62292b2f69e7111ad83c359a060a36a77fa30e7370b',
    type: 'image/png',
  },
} as const;

export function memorabiliaAsset(id: string) {
  if (!Object.hasOwn(memorabilia, id)) return undefined;
  const asset = memorabilia[id as keyof typeof memorabilia];
  return { ...asset, key: `media/memorabilia/${asset.sha256}` };
}

export function memorabiliaUrl(id: string) {
  const asset = memorabiliaAsset(id);
  return asset && `/api/memorabilia-image/${id}/${asset.sha256}`;
}
