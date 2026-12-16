# SL1 · the Generations move — records (2026-12-16)

What `supabase/saved-folders-2026-12/02-generations-folders.sql` changes, read just before it ran: 148 output pointers of
the team account (561c2781…) sitting loose in a character's top folder. 146 move into the `Generations` subfolder of the
girl each was made for (the generation's character; Bartolic 05:54Z on the 21 Valentine outputs in Elena's folder: "do
whatever u think is best"), 2 go to the Trash (the same Valentine output saved a second time into Elena, 13 s after the
first save into Valentine). No media, generation row or Trending save is touched.

Undo: `update public.saved_items set folder_id = '<old folder id>' where id in (<that group's ids>);` per group below,
and Restore the Trash row "2 saves from Elena (also in Valentine)" in the app's Trash.

| sits in (old folder) | old folder id | goes to | pointers |
|---|---|---|---|
| Anna | `d3d20183-194e-4add-a18e-35b863bbc183` | Anna/Generations | 6 |
| Aria | `fc012841-925e-4281-ac4d-f9de30361f52` | Aria/Generations | 19 |
| Elena | `2646f671-963f-4dea-9075-1dd4dfe9dcbf` | Valentine/Generations | 19 |
| Elena | `2646f671-963f-4dea-9075-1dd4dfe9dcbf` | the Trash | 2 |
| Elena | `2646f671-963f-4dea-9075-1dd4dfe9dcbf` | Elena/Generations | 1 |
| Isa | `eb32583e-cf84-47d1-93bf-3eaeb61f32ba` | Isa/Generations | 1 |
| Katzu | `bccb5b59-589b-4d59-a47a-c2b9ecb0fdca` | Katzu/Generations | 25 |
| Valentine | `e8b75d98-6820-449f-abc5-e6210586917a` | Valentine/Generations | 74 |
| Valentine | `e8b75d98-6820-449f-abc5-e6210586917a` | Aria/Generations | 1 |

## Anna → Anna/Generations (6)

```
a6c7dc0d-2ff5-4bad-b9bc-7640808dfebb
df86ff15-ed49-4c9a-8ae8-f233c855ad7f
32d3fdf4-c9e2-4f5c-88b5-9197032ad6f2
f546f4f7-1d62-4320-8739-cd3557feef90
9ed98954-9cf7-45c5-8e92-08337a40ff45
6481b4d9-af9a-4e21-8849-c8bf7e7885fa
```

## Aria → Aria/Generations (19)

```
a9c12416-a79e-4fec-af57-12690995d49c
c75b743c-cd6b-4928-bbd9-95c3174592d3
b1ca2ee1-a0a6-42ad-b093-21a3e71d5514
79eab2a4-3707-4b03-8e3c-b5540570a3b6
7aa0b444-8f84-45f5-b3da-c54e6ce78e6a
a42ca7c8-f4a7-4cc6-80de-e88d0a6a8710
5cda4125-35c5-4039-a823-db1c8224e5cb
23fb5d18-16c1-4fdf-8130-b31170903330
2043301e-d8d8-4ba8-a254-98a2ee856ab9
86bc8bda-9791-423b-bd09-406f0fbfde6f
598f93d5-323f-47c5-94fa-98f091d69d2f
654e141f-1e5d-4e24-ba3b-e0e1f551198c
cee9e33f-7e55-4ce1-91f2-03d69353e8bd
9669be1b-5893-478b-ab73-f22fb4c162b5
0a9fe39b-bee9-48ef-ac09-35fca716a998
675c097c-f20a-49a9-a210-20faabc15d25
337f79b5-d9e2-4581-aa8a-0deef20f5a73
23778a22-4f7c-4590-b0b5-d4072ee359e5
9c14b80f-82fb-49a6-b956-c4d0e376df4d
```

## Elena → Valentine/Generations (19)

```
a6bc432d-a5af-4de6-b52e-4a0c71ae8526
4c45e1f3-fe85-4f67-8f92-78ae170d0a3c
4b932edb-bea4-4138-a94d-d17bafd53af5
5d6c33e4-222d-429b-9e60-948e422d6eca
5d0d618c-429f-4dc0-a4d1-02a90f5769ff
e52cb632-53d2-41c1-a2c1-6c33075dc76d
cd0dd0be-34fb-4914-9172-557c219bb4a0
b9bdf2bf-a682-429f-a57d-d1c0aa3d3d5f
79e98b23-e6ef-4ef1-815c-e7641a3e426d
b032b80f-94ea-47c5-a3e0-ca64d1077f55
8c2eed9c-099a-4972-92bb-287cdc17b1d6
664249ce-d4fb-4a6a-9839-77bc4e79d558
7055d304-1ce4-4ab1-89ed-be85e149139f
96c25684-329f-4510-b121-7fc3f199956c
63268803-8697-43f1-bc26-f340e5b94fbf
e7c730cb-9ebd-4569-b6a5-6c3928cf57fa
0113a7cd-25d9-4f1e-ba8c-6d885f2fa4c7
2bde5466-3932-4426-93a0-567f0a84133f
e219ad3c-5aa6-42d4-bcf9-faab313c2afa
```

## Elena → the Trash (2)

```
ca26ddef-f312-4dd1-b236-6260fbb2da04
2c2fb687-34b7-44bf-a408-39e13dc52638
```

## Elena → Elena/Generations (1)

```
7e445fcd-c97d-4df5-98cd-8da496518862
```

## Isa → Isa/Generations (1)

```
48669153-4fca-465e-b116-f77c77a6c335
```

## Katzu → Katzu/Generations (25)

```
1e8e2b43-3ec2-4b62-896b-3a89521f6dc9
0023c053-2960-405b-be57-891542427a24
94faf390-1d2d-40d4-81ad-792270b07dae
a481671b-d820-463a-9295-be72d4c2d95b
5d7b3d4b-b3ee-438c-a6ce-17163898d829
26337ea4-7929-4deb-87bf-224a39808dbe
efa7be32-6f86-4767-846a-c8bafc426d12
6b7f2d95-6d89-4fc2-b408-dc19958ae5af
a97b2023-538a-40c5-af9a-e64e95768ea1
25846b91-4395-4fba-8de8-89bab803f817
52475cfb-d1c8-4b5b-8717-a8a8baa89d4b
64b2cb52-66ff-4d95-b907-e12ff89f4cf3
fc1a2add-047e-4810-b578-4835cc40a3e8
778d862f-5873-4e8d-8226-02b5284e98a6
8726ac6a-d0cb-49eb-8c94-06f679eb7511
d28be69a-b461-43b8-b961-67c7da70eb29
3eccacba-1f73-469f-852a-433c904da5d0
08800764-c0d8-41da-a770-244ef3b1406e
847a2c10-e1d8-4577-805c-5ec45f33bedb
6e851af0-6c68-4841-87e4-9fd13632931d
2f246629-6178-4975-b576-52ca045c00d5
929df6cc-e9d4-4f04-beb1-4d1578c936ef
80482ffb-0e7a-4367-967a-4f538cfda04d
50f68893-e856-49aa-95e7-baa054b6e079
1fbb5393-34b1-45b6-9084-eb513ec12824
```

## Valentine → Valentine/Generations (74)

```
83dc6d04-3a9c-4b3e-b9d8-1802c96433a6
a57eb434-9ee6-4e8e-b4b7-a4c626535e30
466892c1-519b-42f0-95b3-d58cd40c444a
f1794c94-5748-45b6-8287-870a6061df0d
18781760-cb5c-4ae8-ae4c-8f4118db654f
a1f6dad4-cbe7-4dc1-a352-b8d445222d98
976c3fae-c3f0-48a8-baad-f6f6827a13e5
2e0c523a-31da-4180-89d2-6a8a9bb9e485
03cd876d-f3c0-421a-92c0-2505871a1d21
3ced4bd8-6c5d-45c3-978a-5f5a68979bc0
e8e84d4e-8bf0-4561-9b72-75e2a87e0a00
d9fd3bce-e876-4e58-a6d2-b34450bac338
48b0a5eb-b3db-4142-a220-3a7aa709d137
7bfa42f4-494d-422f-8d18-97891fb4a9bd
2fd7ed5d-5afd-4004-bab5-f4cfd467052f
647668c5-7c87-46b7-99be-4bf63c6fcf8e
7e8971da-b741-4903-86db-1363ffe0ff65
180cd96b-09a5-4e3f-9f08-f14e4a9dc821
2f53bdae-d473-4e55-820c-9114e2af02aa
5bf13be0-c667-4328-b9af-2c1ae43cd104
2d5948f0-9f01-4778-af08-5e5b4f6169d7
8a870c90-5de7-458e-9b8c-ed29c6645c48
9911f993-8443-42c1-a26c-2c75e1657704
01c81367-c995-43c1-a36f-10fb57582f2e
e5120787-0693-447f-8c07-500127fee8ab
feeebefb-62e4-458f-ab5f-0545e0e1e2f8
9aa4a2c9-0cbd-4371-a1c7-08e49b3b1365
63c95067-01d7-414a-96c4-88b3f1c69f76
2f09cca9-22ba-4087-91cb-f4570fbbcc75
9b1ec90b-3146-4b7c-a1cc-b07b168903a5
86b24a40-db0a-4605-9a7c-ee13b7424255
2fef8a47-3a1f-4713-8800-38426d46a5ad
92899c13-074a-4bab-beb6-2a9167af05c4
3bcb347e-77a0-4a8f-b0c3-4501a7ee8105
4238a0dc-1547-46c5-8da8-ec540bb17962
f19ec567-9fcc-43c2-88bc-59f43439d23e
0ff69bbd-ac8a-4ba5-9611-00a3e347ab4c
b3959785-9a3e-4417-bcce-31b0ea1bcfb4
07105ad4-d0c3-41d2-b494-032dd9cb05c4
7f6cb2cf-7833-4561-b3b4-bafca31974fb
3e3577e7-1f54-449f-a739-662d3fbde415
1c7601b4-ef45-427f-a9f3-fed40853ed9b
37dcf27a-bbff-49d2-af71-a58955996100
0879ecff-5365-42f8-9cbf-0247134099d7
a81e90a6-09c5-4cd4-91b0-0708f1b84198
d8f65d08-9264-48de-9c93-167621d259d2
2fbed709-d76c-4424-91ac-5964758a6a4f
e6358fb4-8582-4725-aacb-077637c17f68
6d497552-a265-4430-963f-7c2a0a26907a
39b116ad-63e6-4cfe-b570-1d3b6cbc0c5f
eee68f76-9a12-4d1e-b86e-2f5f292f88f2
108f59c5-d4eb-4711-bdb7-34d541b01344
79f18ad1-cf9d-43d7-b11c-aafad55e383f
ecb08768-85d5-43ec-971f-e25a9e8c8b47
5d2a8182-dfe7-4c57-a226-3ac3c578393f
5f4ebd33-dca4-4e71-aeae-a4a5c62ae9e9
4dfe718d-7a3a-4d7f-8a0c-71be7db199e6
d32dd9dd-2a16-4317-86c9-0f89f33a9847
5acde5ac-59b1-4891-a929-9bf4f91d1a4a
38bf0c27-c560-4e87-8a27-7a5cc06cd5c8
9c02b8d9-6ce8-480d-88ad-a252d607fc33
4778cba4-69fc-486d-ade3-905d3b9e0454
e7d43fd5-3bc4-4c80-909a-0525b33a6f52
d1650e26-66ec-48c4-94ec-2bb69ba1ad8b
dbab6867-ae47-44ea-becd-c2fbbe734278
3f616045-53f8-478f-ae20-71cadd5a3e1d
bd1a5b6b-207e-4ac0-9a04-f718ac1b5cdc
d93daeab-086d-420d-acdf-dbd6a9c1bccf
d6c5f3b2-8350-4e63-8d19-972b15de91e8
c9b48d95-d50c-4d14-a72a-4c9a76440708
7320f35d-b675-4633-a811-55d7f8d2b5b7
310eb9e3-ccfe-40d9-9b60-c3a31dce1e84
4c476f19-98bf-4e41-ae3a-d8da806ba90d
f361bcab-9ac7-4b61-a29c-67e92ed5d200
```

## Valentine → Aria/Generations (1)

```
498be822-2eb3-4a2d-b37b-7d216d1cfc5e
```

## The two Trash rows, whole (for a re-insert if the Trash row is ever gone)

```json
[
 {
  "id": "2c2fb687-34b7-44bf-a408-39e13dc52638",
  "user_id": "561c2781-1ac1-4914-8501-82ccb4669f37",
  "folder_id": "2646f671-963f-4dea-9075-1dd4dfe9dcbf",
  "item_id": null,
  "character_id": "22c3723c-eb50-47ec-9d88-a4d26c81e7aa",
  "note": null,
  "sort": 0,
  "created_at": "2026-12-15T05:37:56.667892+00:00",
  "generation_id": "0cabbe27-92e5-8fb4-a425-c6bc2788b8a6",
  "media_index": -1,
  "saved_by": "9834611f-1c9d-4374-b6cb-e2c761cec2c4",
  "file": null
 },
 {
  "id": "ca26ddef-f312-4dd1-b236-6260fbb2da04",
  "user_id": "561c2781-1ac1-4914-8501-82ccb4669f37",
  "folder_id": "2646f671-963f-4dea-9075-1dd4dfe9dcbf",
  "item_id": null,
  "character_id": "22c3723c-eb50-47ec-9d88-a4d26c81e7aa",
  "note": null,
  "sort": 0,
  "created_at": "2026-12-14T13:55:28.62502+00:00",
  "generation_id": "6b1f5e21-86dc-8b0f-8b69-d0fac6e3f743",
  "media_index": -1,
  "saved_by": "9834611f-1c9d-4374-b6cb-e2c761cec2c4",
  "file": null
 }
]
```
