-- 編集できる範囲は、閲覧できる範囲以下にする（見えないものを書き換えられないように）
-- PermissionScopeは宣言した順（NONE < OWN < ALL）に大小が付くので、そのまま比べる。Prismaのschemaでは書けないのでSQLで足す
ALTER TABLE "employee_access_setting"
ADD CONSTRAINT "employee_access_setting_previous_family_scope_check" CHECK ("previous_family_edit" <= "previous_family_view"),
ADD CONSTRAINT "employee_access_setting_contact_scope_check" CHECK ("contact_edit" <= "contact_view"),
ADD CONSTRAINT "employee_access_setting_project_history_scope_check" CHECK ("project_history_edit" <= "project_history_view");
