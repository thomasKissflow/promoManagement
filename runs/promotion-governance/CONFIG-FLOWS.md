# Configuration flows (rebase T1.1): contract for the app mapping

Live on `Promotion_Management_POC_A00`, read back 2026-10-05 09:18 UTC by `tooling/kf/apply-rebase-t11.mjs` (ids from `apply-state/rebase-t11.json`). Source of the IR change: `tooling/kf/rebase-t11-ir.mjs`. Regenerate this note with `node tooling/kf/rebase-t11-contract.mjs`.

**Rules for services (T1.3)**
- Field ids below are the REST keys. Select values are the list items shown here (labels, not the app's keys); map label ↔ key in `forward.ts` / `inverse.ts`.
- An off-list Select or Multiselect value is accepted with 200 and **silently clears the field** (P9): validate against the list before writing.
- Multiselect values are string arrays. References are written as `{ "_id": "<row id>" }`.
- `Config_Status` (Active / Retired) is how a row is retired: never delete. Flows that already had `Is_Active` keep it as their status.
- The built-in Admin role writes every configuration flow natively; internal roles read; Principal and Retail Partner read Activity Type, Stage Map and Dispute Route only; every role writes its own Notification Log rows.
- PG Authority Matrix keeps its live required fields `Rule_Name`, `Min_Amount` (write 0 for no floor) and the hidden `Required_Authority_Level` (write any list item, e.g. `None`); `Min_Amount` / `Max_Amount` are the rule's amount band.
- Multi-valued app fields are stored as JSON text: `Recipients_JSON` (NotificationRecipient[]), `Log_JSON` (delegation log), `Value_JSON` (policy value), `Tax_Class_By_Country` (`{"AE":"standard"}`).

## New flows (13 dataforms)

| Flow | Id | Status | App collection (`ConfigWorld`) | Grants |
|---|---|---|---|---|
| PG Legal Entity | `PG_Legal_Entity_A00` | Live | `legalEntities` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Sales Unit | `PG_Sales_Unit_A00` | Live | `salesUnits` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Activity Type | `PG_Activity_Type_A00` | Live | `activityTypes` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads, Principal reads, Retail Partner reads |
| PG Approver Directory | `PG_Approver_Directory_A00` | Live | `approverDirectory` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Delegation | `PG_Delegation_A00` | Live | `delegations` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Notification Rule | `PG_Notification_Rule_A00` | Live | `notificationRules` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Notification Log | `PG_Notification_Log_A00` | Live | `notificationLog` | Trade Marketing writes (own rows), Commercial Finance writes (own rows), Approver writes (own rows), Field Merchandiser writes (own rows), Claims Analyst writes (own rows), Principal writes (own rows), Retail Partner writes (own rows), Executive reads |
| PG Stage Map | `PG_Stage_Map_A00` | Live | `stageMap` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads, Principal reads, Retail Partner reads |
| PG Tax Class | `PG_Tax_Class_A00` | Live | `taxClasses` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG GL Account | `PG_GL_Account_A00` | Live | `glAccounts` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Posting Rule | `PG_Posting_Rule_A00` | Live | `postingRules` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Principal Margin | `PG_Principal_Margin_A00` | Live | `principalMargins` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads |
| PG Dispute Route | `PG_Dispute_Route_A00` | Live | `disputeRoutes` | Trade Marketing reads, Commercial Finance reads, Approver reads, Field Merchandiser reads, Claims Analyst reads, Executive reads, Principal reads, Retail Partner reads |

### PG Legal Entity `PG_Legal_Entity_A00`

Configuration: a company code with its country, currency and the default tax class for its lines. One by default, several allowed.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Entity_Name` | Text |  | yes |
| `Entity_Code` | Text |  | yes |
| `Country` | Text |  | yes |
| `Currency_Code` | Text |  |  |
| `Default_Tax_Class` | Text |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG Sales Unit `PG_Sales_Unit_A00`

Configuration: an organisation unit (region, branch or channel). Approver directory rows and customer accounts are scoped by it.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Unit_Name` | Text |  | yes |
| `Unit_Code` | Text |  | yes |
| `Unit_Type` | Select | list PG Unit Type (`PG_Unit_Type_A00`) |  |
| `Legal_Entity` | Reference | → PG Legal Entity (`PG_Legal_Entity_A00`) |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG Activity Type `PG_Activity_Type_A00`

Configuration: activity class and type, with its posting class, proof rule and optional steps.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Type_Name` | Text |  | yes |
| `Type_Code` | Text |  | yes |
| `Activity_Class` | Select | list PG Activity Class (`PG_Activity_Class_A00`) |  |
| `Posting_Class` | Select | list PG Posting Class (`PG_Posting_Class_A00`) |  |
| `Proof_Rule` | Select | list PG Proof Rule (`PG_Proof_Rule_A00`) |  |
| `Optional_Steps` | Multiselect | list PG Optional Step (`PG_Optional_Step_A00`) |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |
| `Type_Notes` | Textarea |  |  |

### PG Approver Directory `PG_Approver_Directory_A00`

Configuration: who fills each position, by scope. One person per row; a blank scope column means All; lower priority wins; same scope and priority = joint approvers.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Directory_Key` | Text |  | yes |
| `Process_Scope` | Select | list PG Directory Scope (`PG_Directory_Scope_A00`) |  |
| `Position` | Select | list PG Position (`PG_Position_A00`) | yes |
| `Role_Type` | Select | list PG Directory Role Type (`PG_Directory_Role_Type_A00`) |  |
| `Person` | Reference | → PG Person (`PG_Person_A00`) | yes |
| `Legal_Entity` | Reference | → PG Legal Entity (`PG_Legal_Entity_A00`) |  |
| `Sales_Unit` | Reference | → PG Sales Unit (`PG_Sales_Unit_A00`) |  |
| `Principal` | Reference | → PG Principal (`PG_Principal_A00`) |  |
| `Customer_Group` | Select | list PG Customer Group (`PG_Customer_Group_A00`) |  |
| `Outlet_Class` | Select | list PG Outlet Class (`PG_Outlet_Class_A00`) |  |
| `Customer_Chain` | Text |  |  |
| `Customer_Account` | Reference | → PG Retail Partner (`PG_Retail_Partner_A00`) |  |
| `Priority_Rank` | Number |  |  |
| `Effective_From` | Date |  |  |
| `Effective_To` | Date |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |
| `Source` | Select | list PG Directory Source (`PG_Directory_Source_A00`) |  |
| `Notes` | Textarea |  |  |

### PG Delegation `PG_Delegation_A00`

Configuration: temporary cover or handover from one person to another, with an optional position and sales-unit filter and the log of tasks moved.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Delegation_Title` | Text |  | yes |
| `From_Person` | Reference | → PG Person (`PG_Person_A00`) | yes |
| `To_Person` | Reference | → PG Person (`PG_Person_A00`) | yes |
| `Kind` | Select | list PG Delegation Kind (`PG_Delegation_Kind_A00`) |  |
| `Position_Filter` | Select | list PG Position (`PG_Position_A00`) |  |
| `Sales_Unit_Filter` | Reference | → PG Sales Unit (`PG_Sales_Unit_A00`) |  |
| `Start_Date` | Date |  |  |
| `End_Date` | Date |  |  |
| `Reassign_Open_Tasks` | Boolean |  |  |
| `Delegation_Status` | Select | list PG Delegation Status (`PG_Delegation_Status_A00`) |  |
| `Applied_On` | Date |  |  |
| `Reverted_On` | Date |  |  |
| `Log_JSON` | Textarea |  |  |

### PG Notification Rule `PG_Notification_Rule_A00`

Configuration: event, recipients and template (English and Arabic). No recipient is hard-coded anywhere else.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Rule_Code` | Text |  | yes |
| `Event` | Select | list PG Notification Event (`PG_Notification_Event_A00`) |  |
| `Recipients_JSON` | Textarea |  |  |
| `Recipients_Summary` | Text |  |  |
| `Channel` | Select | list PG Notification Channel (`PG_Notification_Channel_A00`) |  |
| `Subject_EN` | Text |  |  |
| `Body_EN` | Textarea |  |  |
| `Subject_AR` | Text |  |  |
| `Body_AR` | Textarea |  |  |
| `Days_Offset` | Number |  |  |
| `Is_Active` | Boolean |  |  |

### PG Notification Log `PG_Notification_Log_A00`

Outbox: every in-app notice and simulated email, with the rule, recipient and record it concerns.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Log_Subject` | Text |  | yes |
| `Notification_Rule` | Reference | → PG Notification Rule (`PG_Notification_Rule_A00`) |  |
| `Event` | Select | list PG Notification Event (`PG_Notification_Event_A00`) |  |
| `Recipient_Person` | Reference | → PG Person (`PG_Person_A00`) |  |
| `Recipient_Label` | Text |  |  |
| `Channel` | Select | list PG Notification Channel (`PG_Notification_Channel_A00`) |  |
| `Body` | Textarea |  |  |
| `Record_Flow` | Text |  |  |
| `Record_Id` | Text |  |  |
| `Sent_At` | DateTime |  |  |
| `Delivery_Status` | Select | list PG Notification Status (`PG_Notification_Status_A00`) |  |

### PG Stage Map `PG_Stage_Map_A00`

Configuration: stage code to business label, spine stage, approval level, position and placeholder ERP statuses. Keyed on codes, never on step names.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Stage_Code` | Text |  | yes |
| `Stage_Process` | Select | list PG Stage Process (`PG_Stage_Process_A00`) |  |
| `Native_Step_Id` | Text |  |  |
| `Native_Step_Name` | Text |  |  |
| `Stage_Label` | Text |  |  |
| `Spine_Stage` | Select | list PG Spine Stage (`PG_Spine_Stage_A00`) |  |
| `Approval_Level` | Number |  |  |
| `Position` | Select | list PG Position (`PG_Position_A00`) |  |
| `Overdue_Twin_Of` | Text |  |  |
| `ERP_Status` | Text |  |  |
| `ERP_SendBack_Status` | Text |  |  |
| `ERP_Cancel_Status` | Text |  |  |
| `Cancel_Phase` | Select | list PG Cancel Phase (`PG_Cancel_Phase_A00`) |  |
| `Open_Closed` | Select | list PG Open Closed (`PG_Open_Closed_A00`) |  |
| `Sort_Order` | Number |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG Tax Class `PG_Tax_Class_A00`

Configuration: tax class by country to rate, for per-line tax. Tax codes are neutral placeholders a customer maps to its own.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Tax_Class_Name` | Text |  | yes |
| `Class_Code` | Text |  | yes |
| `Country` | Text |  | yes |
| `Tax_Kind` | Select | list PG Tax Kind (`PG_Tax_Kind_A00`) |  |
| `Rate_Pct` | Number |  |  |
| `Tax_Code` | Text |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG GL Account `PG_GL_Account_A00`

Configuration: the GL account per posting component (distributor share, margin adjustment, fund draw). Codes are neutral placeholders.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `GL_Name` | Text |  | yes |
| `Component` | Select | list PG GL Component (`PG_GL_Component_A00`) |  |
| `Account_No` | Text |  |  |
| `Document_Type` | Text |  |  |
| `Posting_Key` | Text |  |  |
| `Tax_Code` | Text |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG Posting Rule `PG_Posting_Rule_A00`

Configuration: recovery, principal-tax and customer-document rules in one table. Key columns a kind does not use stay blank.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Rule_Label` | Text |  | yes |
| `Rule_Kind` | Select | list PG Posting Rule Kind (`PG_Posting_Rule_Kind_A00`) | yes |
| `Principal_Origin` | Select | list PG Principal Origin (`PG_Principal_Origin_A00`) |  |
| `Posting_Class` | Select | list PG Posting Class (`PG_Posting_Class_A00`) |  |
| `Fund_Check` | Select | list PG Fund Check (`PG_Fund_Check_A00`) |  |
| `Entity_Country` | Text |  |  |
| `Customer_Country` | Text |  |  |
| `Recovery_Method` | Select | list PG Recovery Method (`PG_Recovery_Method_A00`) |  |
| `Document_Type` | Text |  |  |
| `Posting_Key` | Text |  |  |
| `Debit_Note_Required` | Boolean |  |  |
| `Tax_Code` | Text |  |  |
| `Tax_Calculated` | Boolean |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |
| `Rule_Notes` | Textarea |  |  |

### PG Principal Margin `PG_Principal_Margin_A00`

Configuration: margin % by principal and activity class or type. No row means 0%; a type row beats a class row.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Margin_Label` | Text |  | yes |
| `Principal` | Reference | → PG Principal (`PG_Principal_A00`) | yes |
| `Activity_Class` | Select | list PG Activity Class (`PG_Activity_Class_A00`) |  |
| `Activity_Type` | Reference | → PG Activity Type (`PG_Activity_Type_A00`) |  |
| `Margin_Pct` | Number |  |  |
| `Config_Status` | Select | list PG Config Status (`PG_Config_Status_A00`) |  |

### PG Dispute Route `PG_Dispute_Route_A00`

Configuration: dispute reason to category, counterparty, route target and an optional extra (level 4) approval, with its SLA.

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Route_Name` | Text |  | yes |
| `Reason` | Select | list PG Dispute Reason (`PG_Dispute_Reason_A00`) | yes |
| `Dispute_Category` | Select | list PG Dispute Category (`PG_Dispute_Category_A00`) |  |
| `Counterparty` | Select | list PG Counterparty (`PG_Counterparty_A00`) |  |
| `Route_To` | Select | list PG Dispute Route Target (`PG_Dispute_Route_Target_A00`) |  |
| `Requires_Extra_Approval` | Boolean |  |  |
| `SLA_Days` | Number |  |  |
| `Is_Active` | Boolean |  |  |

## Field additions on existing flows (ids kept)

All additions are optional and appended to the form. No live field changed. P8 type changes got a **new** field id; the old field keeps its id, type and data and its native form column is hidden (`IsHidden`), never deleted.

### PG Principal `PG_Principal_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Origin_Country` | Text |  |  |
| `Workspace_Access` | Boolean |  |  |
| `Supplier_Account` | Text |  |  |
| `Fund_Account` | Text |  |  |
| `Tax_Applicable` | Boolean |  |  |
| `Checkpoint` | Select | list PG Principal Checkpoint (`PG_Principal_Checkpoint_A00`) |  |

### PG Retail Partner `PG_Retail_Partner_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Legal_Entity` | Reference | → PG Legal Entity (`PG_Legal_Entity_A00`) |  |
| `Sales_Unit` | Reference | → PG Sales Unit (`PG_Sales_Unit_A00`) |  |
| `Customer_Group` | Select | list PG Customer Group (`PG_Customer_Group_A00`) |  |
| `Outlet_Class` | Select | list PG Outlet Class (`PG_Outlet_Class_A00`) |  |
| `Account_Level` | Select | list PG Account Level (`PG_Account_Level_A00`) |  |
| `Parent_Chain` | Reference | → PG Retail Partner (`PG_Retail_Partner_A00`) |  |
| `Chain_Code` | Text |  |  |
| `Settlement_Account` | Text |  |  |
| `Origin_Country` | Text |  |  |
| `Engagement_Mode` | Select | list PG Engagement Mode (`PG_Engagement_Mode_A00`) |  |

- Hidden (P8): `Retail_Group` (Text) → replaced by `Customer_Group`.

### PG Brand `PG_Brand_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Is_Delisted` | Boolean |  |  |
| `Tax_Class` | Text |  |  |

### PG SKU `PG_SKU_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Is_Delisted` | Boolean |  |  |
| `Tax_Class` | Text |  |  |
| `Tax_Class_By_Country` | Text |  |  |

### PG Authority Matrix `PG_Authority_Matrix_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Preset` | Select | list PG Approval Preset (`PG_Approval_Preset_A00`) |  |
| `Rule_Process` | Select | list PG Rule Process (`PG_Rule_Process_A00`) |  |
| `Cofunding_Min` | Number |  |  |
| `Cofunding_Max` | Number |  |  |
| `Principal_Workspace` | Select | list PG Workspace Condition (`PG_Workspace_Condition_A00`) |  |
| `Utilisation_Min` | Number |  |  |
| `Activity_Type` | Reference | → PG Activity Type (`PG_Activity_Type_A00`) |  |
| `Customer_Group` | Select | list PG Customer Group (`PG_Customer_Group_A00`) |  |
| `L1_Mode` | Select | list PG Level Mode (`PG_Level_Mode_A00`) |  |
| `L2_Mode` | Select | list PG Level Mode (`PG_Level_Mode_A00`) |  |
| `L3_Mode` | Select | list PG Level Mode (`PG_Level_Mode_A00`) |  |
| `L4_Mode` | Select | list PG Level Mode (`PG_Level_Mode_A00`) |  |
| `Funds_Mode` | Select | list PG Funds Mode (`PG_Funds_Mode_A00`) |  |
| `Principal_Mode` | Select | list PG Principal Mode (`PG_Principal_Mode_A00`) |  |
| `Effective_From` | Date |  |  |
| `Effective_To` | Date |  |  |

- Hidden (P8): `Mechanic` (Reference) → replaced by `Activity_Type`.
- Hidden (P8): `Required_Authority_Level` (Select, still required on the live field: writers send a value until it is relaxed) → replaced by `L1_Mode`, `L2_Mode`, `L3_Mode`, `L4_Mode`.
- Hidden (P8): `Required_Authority_Level_Code` (Number) → replaced by `L1_Mode`, `L2_Mode`, `L3_Mode`, `L4_Mode`.

### PG Policy `PG_Policy_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Value_JSON` | Textarea |  |  |
| `Policy_Group` | Select | list PG Policy Group (`PG_Policy_Group_A00`) |  |
| `Is_Assumption` | Boolean |  |  |
| `Is_Locked` | Boolean |  |  |

### PG Person `PG_Person_A00`

| Field id | Type | List / reference | Required |
|---|---|---|---|
| `Person_Status` | Select | list PG Person Status (`PG_Person_Status_A00`) |  |
| `Contact_Role` | Select | list PG Contact Role (`PG_Contact_Role_A00`) |  |

- Hidden (P8): `Authority_Level` (Select) → retired, no replacement.

## Lists

New (41):

| List | Id | Items |
|---|---|---|
| PG Config Status | `PG_Config_Status_A00` | Active · Retired |
| PG Unit Type | `PG_Unit_Type_A00` | Region · Branch · Channel |
| PG Customer Group | `PG_Customer_Group_A00` | Modern Trade / Key Account · Traditional Trade · Food Service · E-Commerce |
| PG Outlet Class | `PG_Outlet_Class_A00` | Hypermarket · Supermarket · Convenience · Wholesale |
| PG Account Level | `PG_Account_Level_A00` | Chain · Account |
| PG Engagement Mode | `PG_Engagement_Mode_A00` | Portal · Offline |
| PG Principal Checkpoint | `PG_Principal_Checkpoint_A00` | Pre-plan · Post-approval · Both |
| PG Activity Class | `PG_Activity_Class_A00` | Promotion · Returns |
| PG Posting Class | `PG_Posting_Class_A00` | Discount · Service |
| PG Proof Rule | `PG_Proof_Rule_A00` | Document · Photo · Sell-out · Invoice |
| PG Optional Step | `PG_Optional_Step_A00` | Customer acceptance · Readiness · Review |
| PG Approval Preset | `PG_Approval_Preset_A00` | Reference · Governed · Lean · Custom |
| PG Rule Process | `PG_Rule_Process_A00` | Activity · Agreement · Re-approval · Retro |
| PG Level Mode | `PG_Level_Mode_A00` | Required · If found · Off |
| PG Funds Mode | `PG_Funds_Mode_A00` | Required · Off |
| PG Principal Mode | `PG_Principal_Mode_A00` | If co-funding and workspace · If workspace · Always · Off |
| PG Workspace Condition | `PG_Workspace_Condition_A00` | Any · Yes · No |
| PG Position | `PG_Position_A00` | Key Account Lead · Sales Manager · Sales Unit Head · Commercial Director · Finance Reviewer · Posting Approver · Finance Controller |
| PG Directory Scope | `PG_Directory_Scope_A00` | All · Activity · Agreement · Deduction |
| PG Directory Role Type | `PG_Directory_Role_Type_A00` | Primary · Escalation |
| PG Directory Source | `PG_Directory_Source_A00` | Manual · Import · Reference migration |
| PG Delegation Kind | `PG_Delegation_Kind_A00` | Temporary cover · Handover |
| PG Delegation Status | `PG_Delegation_Status_A00` | Planned · Active · Ended · Cancelled |
| PG Stage Process | `PG_Stage_Process_A00` | Activity · Agreement · Rebate settlement · Change request · Deduction |
| PG Spine Stage | `PG_Spine_Stage_A00` | Request · Role assignment · Approval · Principal · Approved · Execution · Finance review · Posting · Principal acceptance · Review · Completed · Cancelled |
| PG Cancel Phase | `PG_Cancel_Phase_A00` | Pre-approval · Post-approval |
| PG Open Closed | `PG_Open_Closed_A00` | Open · Closed · Cancelled |
| PG Tax Kind | `PG_Tax_Kind_A00` | Standard · Zero-rated · Exempt · Out of scope |
| PG GL Component | `PG_GL_Component_A00` | Distributor share · Margin adjustment · Fund draw |
| PG Posting Rule Kind | `PG_Posting_Rule_Kind_A00` | Recovery · Principal tax · Customer document |
| PG Principal Origin | `PG_Principal_Origin_A00` | Local · Foreign |
| PG Fund Check | `PG_Fund_Check_A00` | NA · Yes · No |
| PG Recovery Method | `PG_Recovery_Method_A00` | Debit note · Fund draw |
| PG Notification Event | `PG_Notification_Event_A00` | Submitted · Level pending · Sent back · Escalated · Principal approval needed · Activity approved · Cancel requested · Cancellation approved · Cancelled during campaign · Proof due · Finance returned · Posted · Principal comment · Principal dispute · Deduction to claim · Rebate due · Agreement activated · Draft retired · Bulk import completed · Delegation changed · Routing blocked · Routing tampered |
| PG Notification Channel | `PG_Notification_Channel_A00` | In-app · Email |
| PG Notification Status | `PG_Notification_Status_A00` | Queued · Sent · Read |
| PG Dispute Category | `PG_Dispute_Category_A00` | Finance-related · Non-finance · Other |
| PG Dispute Route Target | `PG_Dispute_Route_Target_A00` | Finance · Initiator · Level 3 |
| PG Person Status | `PG_Person_Status_A00` | Active · Inactive · Left |
| PG Contact Role | `PG_Contact_Role_A00` | Trade · Marketing · Finance · Claims |
| PG Policy Group | `PG_Policy_Group_A00` | Routing · Timers · Cancellation · Finance · Agreements · Notifications · Imports |

Extended (append-only; live items kept in order):

- PG Counterparty `PG_Counterparty_A00`: + Both
- PG Pack Cadence `PG_Pack_Cadence_A00`: + Both
- PG Claim Calc Rule `PG_Claim_Calc_Rule_A00`: + Lump Sum · Slab on Sales · Periodic Fixed
- PG Record Type `PG_Record_Type_A00`: + Legal Entity · Sales Unit · Activity Type · Approval Rule · Approver Directory · Delegation · Notification Rule · Stage Map · Tax Class · GL Account · Posting Rule · Principal Margin · Dispute Route · Customer Account · Principal · Person · Brand · SKU

## Not in T1.1
- Flow renames (PG Retail Partner → Customer Account, PG Authority Matrix → Approval Rule): names and ids are kept; the UI labels them.
- PG Principal Margin × agreement element: the element catalogue arrives with agreements (Phase 5).
- PG Category level and delisted flag (design §9.1 lists them; the plan's T1.1 scope does not); PG Mechanic gained the three claim rules as list items only.
- `app/src/services/kissflow/blueprint.json` and `plan-counts.json` are regenerated in the app checkout (T1.3).
