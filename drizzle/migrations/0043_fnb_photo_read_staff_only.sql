-- Security hardening: make the staff check explicit on the F&B menu photo read rule.
-- Access is not widened: the Owner still reads all menu photos; other staff who may view
-- the F&B catalog read photos of menu items that are not INACTIVE; nobody else reads any.
alter policy fnb_photo_read on storage.objects
 using (
   bucket_id = 'fnb-menu-photos'
   and (select auth.uid()) is not null
   and (
     (select b25_fnb_private.is_owner())
     or (
       (select b25_fnb_private.can_read())
       and exists (
         select 1 from public.fnb_menu_items m
         where m.photo_path = storage.objects.name and m.status <> 'INACTIVE'
       )
     )
   )
 );