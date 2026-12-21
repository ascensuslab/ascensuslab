# SL7 · the Generations folders dissolved — records (2026-12-21)

The data behind `supabase/saved-folders-2026-12/03-dissolve-generations-folders.sql` (read from production on 2026-12-21,
before the SQL runs; account 561c2781…). **Status: APPLIED 2026-12-21 15:36Z** on Bartolic's "apply" (15:28Z), after PR 536
was live and today's 01:22Z daily backup was confirmed: 102 pointers moved, the 6 Generations folders removed; checks 0 folders
left, 0 pointers in one.

## The six folders (all created 2026-12-16 06:36:22Z by SL1's SQL, sort 0, user 561c2781-1ac1-4914-8501-82ccb4669f37)
| Generations folder id | inside her folder | her folder id |
|---|---|---|
| `eceb9e96-c5eb-4e94-a455-fb447897099a` | Anna | `d3d20183-194e-4add-a18e-35b863bbc183` |
| `dea1ebe1-5ec7-4f6a-a217-8fc2bb74d4bc` | Aria | `fc012841-925e-4281-ac4d-f9de30361f52` |
| `482cedae-affd-4e46-bb56-ea0da816b78a` | Elena | `2646f671-963f-4dea-9075-1dd4dfe9dcbf` |
| `32687145-df4a-4724-a2a5-b8c1c5721275` | Isa | `eb32583e-cf84-47d1-93bf-3eaeb61f32ba` |
| `1e5366ad-afe0-4282-aa64-e8003ee713da` | Katzu | `bccb5b59-589b-4d59-a47a-c2b9ecb0fdca` |
| `804a5c30-080e-4844-8e8d-4b768ed3a121` | Valentine | `e8b75d98-6820-449f-abc5-e6210586917a` |

Re-make one for a rollback:
`insert into public.saved_folders (id, user_id, parent_id, name, sort) values ('<id>', '561c2781-1ac1-4914-8501-82ccb4669f37', '<her folder id>', 'Generations', 0);`

## The 102 pointers: where each goes (old folder → new folder; the ids are `saved_items.id`)
Totals: Anna 6 · Aria 20 · Isa 1 · Katzu 25 · Valentine 46 up into her own folder; Valentine 1 → Playback, 1 → Talking;
Elena 1 → Biker girl; Valentine 1 → Real uni girl FR (these four were made from a reel saved in that content folder). The other 98 come from no reel
saved in her folders (most start from Trending directly, or from no reel) or from one saved in her own folder itself, and go
up into her own folder.

### Anna — Generations `eceb9e96-c5eb-4e94-a455-fb447897099a` → **Anna** `d3d20183-194e-4add-a18e-35b863bbc183` · 6
`32d3fdf4-c9e2-4f5c-88b5-9197032ad6f2, 6481b4d9-af9a-4e21-8849-c8bf7e7885fa, 9ed98954-9cf7-45c5-8e92-08337a40ff45, a6c7dc0d-2ff5-4bad-b9bc-7640808dfebb, df86ff15-ed49-4c9a-8ae8-f233c855ad7f, f546f4f7-1d62-4320-8739-cd3557feef90`

### Aria — Generations `dea1ebe1-5ec7-4f6a-a217-8fc2bb74d4bc` → **Aria** `fc012841-925e-4281-ac4d-f9de30361f52` · 20
`0a9fe39b-bee9-48ef-ac09-35fca716a998, 2043301e-d8d8-4ba8-a254-98a2ee856ab9, 23778a22-4f7c-4590-b0b5-d4072ee359e5, 23fb5d18-16c1-4fdf-8130-b31170903330, 337f79b5-d9e2-4581-aa8a-0deef20f5a73, 498be822-2eb3-4a2d-b37b-7d216d1cfc5e, 598f93d5-323f-47c5-94fa-98f091d69d2f, 5cda4125-35c5-4039-a823-db1c8224e5cb, 654e141f-1e5d-4e24-ba3b-e0e1f551198c, 675c097c-f20a-49a9-a210-20faabc15d25, 79eab2a4-3707-4b03-8e3c-b5540570a3b6, 7aa0b444-8f84-45f5-b3da-c54e6ce78e6a, 86bc8bda-9791-423b-bd09-406f0fbfde6f, 9669be1b-5893-478b-ab73-f22fb4c162b5, 9c14b80f-82fb-49a6-b956-c4d0e376df4d, a42ca7c8-f4a7-4cc6-80de-e88d0a6a8710, a9c12416-a79e-4fec-af57-12690995d49c, b1ca2ee1-a0a6-42ad-b093-21a3e71d5514, c75b743c-cd6b-4928-bbd9-95c3174592d3, cee9e33f-7e55-4ce1-91f2-03d69353e8bd`

### Elena — Generations `482cedae-affd-4e46-bb56-ea0da816b78a` → **Biker girl** `13c50ac2-4b03-40cc-801e-092a7037debd` · 1
`7e445fcd-c97d-4df5-98cd-8da496518862`

### Isa — Generations `32687145-df4a-4724-a2a5-b8c1c5721275` → **Isa** `eb32583e-cf84-47d1-93bf-3eaeb61f32ba` · 1
`48669153-4fca-465e-b116-f77c77a6c335`

### Katzu — Generations `1e5366ad-afe0-4282-aa64-e8003ee713da` → **Katzu** `bccb5b59-589b-4d59-a47a-c2b9ecb0fdca` · 25
`0023c053-2960-405b-be57-891542427a24, 08800764-c0d8-41da-a770-244ef3b1406e, 1e8e2b43-3ec2-4b62-896b-3a89521f6dc9, 1fbb5393-34b1-45b6-9084-eb513ec12824, 25846b91-4395-4fba-8de8-89bab803f817, 26337ea4-7929-4deb-87bf-224a39808dbe, 2f246629-6178-4975-b576-52ca045c00d5, 3eccacba-1f73-469f-852a-433c904da5d0, 50f68893-e856-49aa-95e7-baa054b6e079, 52475cfb-d1c8-4b5b-8717-a8a8baa89d4b, 5d7b3d4b-b3ee-438c-a6ce-17163898d829, 64b2cb52-66ff-4d95-b907-e12ff89f4cf3, 6b7f2d95-6d89-4fc2-b408-dc19958ae5af, 6e851af0-6c68-4841-87e4-9fd13632931d, 778d862f-5873-4e8d-8226-02b5284e98a6, 80482ffb-0e7a-4367-967a-4f538cfda04d, 847a2c10-e1d8-4577-805c-5ec45f33bedb, 8726ac6a-d0cb-49eb-8c94-06f679eb7511, 929df6cc-e9d4-4f04-beb1-4d1578c936ef, 94faf390-1d2d-40d4-81ad-792270b07dae, a481671b-d820-463a-9295-be72d4c2d95b, a97b2023-538a-40c5-af9a-e64e95768ea1, d28be69a-b461-43b8-b961-67c7da70eb29, efa7be32-6f86-4767-846a-c8bafc426d12, fc1a2add-047e-4810-b578-4835cc40a3e8`

### Valentine — Generations `804a5c30-080e-4844-8e8d-4b768ed3a121` → **Real uni girl FR** `b6068ffd-3435-4ad8-8865-a4626fba36b7` · 1
(saved 2026-12-21 15:02:59Z, after the first read; re-read at 15:36Z right before the apply: 102 pointers, 0 duplicates)
`ee5cff17-f719-47ff-b506-39c98eb96d07`

### Valentine — Generations `804a5c30-080e-4844-8e8d-4b768ed3a121` → **Playback** `41160db2-3cb5-42c7-ad85-aebae4daa244` · 1
`661349d3-fcc8-420d-a207-e714175be243`

### Valentine — Generations `804a5c30-080e-4844-8e8d-4b768ed3a121` → **Talking** `ab878da4-16ba-42db-9464-a78b0a3d9c98` · 1
`18781760-cb5c-4ae8-ae4c-8f4118db654f`

### Valentine — Generations `804a5c30-080e-4844-8e8d-4b768ed3a121` → **Valentine** `e8b75d98-6820-449f-abc5-e6210586917a` · 46
`0113a7cd-25d9-4f1e-ba8c-6d885f2fa4c7, 07105ad4-d0c3-41d2-b494-032dd9cb05c4, 0879ecff-5365-42f8-9cbf-0247134099d7, 0ff69bbd-ac8a-4ba5-9611-00a3e347ab4c, 108f59c5-d4eb-4711-bdb7-34d541b01344, 1c7601b4-ef45-427f-a9f3-fed40853ed9b, 27b32276-e433-4fda-99a2-53db5ec2d01a, 2bde5466-3932-4426-93a0-567f0a84133f, 2fbed709-d76c-4424-91ac-5964758a6a4f, 2fef8a47-3a1f-4713-8800-38426d46a5ad, 310eb9e3-ccfe-40d9-9b60-c3a31dce1e84, 37dcf27a-bbff-49d2-af71-a58955996100, 38bf0c27-c560-4e87-8a27-7a5cc06cd5c8, 3bcb347e-77a0-4a8f-b0c3-4501a7ee8105, 3f616045-53f8-478f-ae20-71cadd5a3e1d, 466892c1-519b-42f0-95b3-d58cd40c444a, 4b932edb-bea4-4138-a94d-d17bafd53af5, 4c45e1f3-fe85-4f67-8f92-78ae170d0a3c, 4c476f19-98bf-4e41-ae3a-d8da806ba90d, 5d0d618c-429f-4dc0-a4d1-02a90f5769ff, 5d6c33e4-222d-429b-9e60-948e422d6eca, 664249ce-d4fb-4a6a-9839-77bc4e79d558, 6d497552-a265-4430-963f-7c2a0a26907a, 7320f35d-b675-4633-a811-55d7f8d2b5b7, 79e98b23-e6ef-4ef1-815c-e7641a3e426d, 83dc6d04-3a9c-4b3e-b9d8-1802c96433a6, 8c2eed9c-099a-4972-92bb-287cdc17b1d6, 92899c13-074a-4bab-beb6-2a9167af05c4, a1f6dad4-cbe7-4dc1-a352-b8d445222d98, a57eb434-9ee6-4e8e-b4b7-a4c626535e30, a6bc432d-a5af-4de6-b52e-4a0c71ae8526, a81e90a6-09c5-4cd4-91b0-0708f1b84198, b032b80f-94ea-47c5-a3e0-ca64d1077f55, b3959785-9a3e-4417-bcce-31b0ea1bcfb4, bd1a5b6b-207e-4ac0-9a04-f718ac1b5cdc, c20f09fc-6958-4195-8fc6-d2ca9d97792d, c9b48d95-d50c-4d14-a72a-4c9a76440708, d32dd9dd-2a16-4317-86c9-0f89f33a9847, d8f65d08-9264-48de-9c93-167621d259d2, d93daeab-086d-420d-acdf-dbd6a9c1bccf, dbab6867-ae47-44ea-becd-c2fbbe734278, e52cb632-53d2-41c1-a2c1-6c33075dc76d, e6358fb4-8582-4725-aacb-077637c17f68, e7c730cb-9ebd-4569-b6a5-6c3928cf57fa, f1794c94-5748-45b6-8287-870a6061df0d, f361bcab-9ac7-4b61-a29c-67e92ed5d200`

## Undo
`update public.saved_items set folder_id = '<Generations folder id>' where id in (<the ids of that group>);` after re-making the folder.
