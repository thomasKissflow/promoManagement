## Page 1

1 | P a g e 
 
 
 
 
 
 
 
 
 
System Requirement Specifications 
Promotions Management System 
Western International Group - NestO 

## Page 2

2 | P a g e  
 
Contents 
1.0 Revision History: ..................................................................................................................................... 3 
2.0 Document Authorship and Approval...................................................................................................... 3 
3.0 About Nesto: .......................................................................................................................................... 3 
4.0 Project Objective: ................................................................................................................................... 3 
5.0 In Scope .................................................................................................................................................. 4 
6.0 Business Process Overview .................................................................................................................... 5 
7.0 User Roles: ............................................................................................................................................. 6 
8.0 Expected Process (TO-BE)....................................................................................................................... 7 
8.1. Promotion Management ..................................................................................................................... 7 
8.1.1. Promotion: ................................................................................................................................... 7 
8.1.1.1. Use Case: Create Promotion ................................................................................................. 8 
8.1.1.2. Use Case: Consolidated Report and Promotion List ........................................................... 13 
8.1.1.3. Use Case: Email and Edit Promotion List (Required quantity) ............................................ 18 
8.1.1.4. Use Case: Check Division Articles ........................................................................................ 21 
8.1.1.5. Use Case: Warehouse and Dispatch ................................................................................... 23 
8.1.1.6. Use Case: Receive order quantity ....................................................................................... 25 
8.1.1.7. Use Case: Final Report ........................................................................................................ 27 
8.1.1.8. Final Workflow .................................................................................................................... 29 
 
 
 
 
 
 
 
 
 
 
 
 
 


## Page 3

3 | P a g e  
 
1.0 About Nesto: 
Nesto Hypermarket WIG Dubai is part of the Nesto Group, a prominent retail chain in the Middle East. The 
WIG (Western International Group) operates this branch. Here are some key details about Nesto 
Hypermarket WIG Dubai: 
 Overview: Nesto Hypermarket is known for providing a wide variety of products including groceries, 
electronics, clothing, household items, and more. It caters to a diverse customer base by offering 
competitive prices and frequent promotions. 
 Locations: Nesto Hypermarkets are strategically located in several areas in Dubai, making them 
accessible to a large populatio n. The specific location under WIG would be one among the many 
branches they have established in the region. 
2.0 Project Objective: 
The primary objective of the Promotion Management System project is to design and implement a structured 
and automated process for managing promotional activities within a retail organization. Leveraging SAP 
master data and automated communication tools, the system aims to enhance the efficiency, accuracy, and 
coordination of promotional item handling from initiation to fulfilment. The key goals are: 
 
 
 
 

## Page 4

4 | P a g e  
 
1. Accurate and Timely Data Upload: Ensure accurate and timely uploading of promotion lists, including 
essential details such as article number, description, unit of m easure (UOM), selling price, required 
quantity, and submission end time. 
2. Efficient Communication: Automate communication by triggering emails to store managers, store 
buyers, and heads of departments (HODs), providing a link to the promotion list and ensur ing all 
stakeholders are well-informed. 
3. Streamlined Data Entry and Tracking: Allow store buyers to download the promotion list, enter the 
required quantities, and upload this data back into the system before the deadline. Display current 
stock and sales data to assist in decision-making. 
4. Centralized Reporting: Provide Head Office (HO) buyers with consolidated  reports from all stores to 
analyse total required quantities, enabling informed decisions on stock distribution. 
5. Differentiation between Private and Normal Articles: Implement differentiated handling for private 
label and normal articles, catering to their specific requirements, including stock checks, warehouse 
arrangements, and quantity adjustments. 
6. Warehouse Coordination: Ensure accurate management of stock dispatch by warehouse receivers, 
creation of invoices or stock transfers, and effective communication with store receivers. 
7. Final Reporting and Adjustments: Generate final reports for HO buyers, HODs, and store buyers, and 
manage any discrepancies in quantities received, ensuring the process is complete and accurate. 
3.0 In Scope 
1. Integration with SAP master data for fetching product, pricing, and stock information. 
2. Creation of promotion lists by HO buyers. 
3. Automated email notifications to stakeholders (store managers, buyers, HODs). 
4. Entry of required quantities by store buyers. 
5. Consolidated reporting and quantity editing by HO buyers. 
6. Differentiation and separate handling of private label and normal articles. 
7. Warehouse stock checks, dispatching, and order fulfilment processes. 
8. Generation of invoices, stock transfers, and GRNs (Goods Received Notes). 
9. Variance tracking and adjustments for received quantities. 
10. Final reporting for HO buyers, HODs, and store buyers. 
 
 
 
 
 
 


## Page 5

5 | P a g e  
 
 
4.0 Business Process Overview 
The Promotions Management System is designed to facilitate and streamline the planning, communication, 
execution, and monitoring of promotional activities within the retail  organization. The process involves 
multiple stakeholders, including HO (Head Office) buyers, store managers, store buyers, and HODs (Heads 
of Departments), ensuring coordinated efforts across various departments. 
1. The process flow can be summarized as follows: 
a. HO buyers create promotion lists with product details, required quantities, and select target 
stores. 
b. Automated emails are triggered to store managers, store buyers, and HODs with the 
promotion list details. 
c. Store buyers download the promotion list, enter required quantities, and upload the data 
back into the system. 
d. HO buyers access a consolidated report, review the required quantities, and make necessary 
edits. 
e. The system differentiates between private label and normal articles for specific handling. 
f. Private level buyers and HO buyers check warehouse stock availability and place orders if 
needed. 
g. Warehouse receivers dispatch the required quantities to stores, creating invoices or stock 
transfers. 
h. Store receivers receive the orders, track variances, and generate GRVs (Goods Received 
Vouchers). 
i. Final reports are generated and disseminated to HO buyers, HODs, and store buyers for 
review and decision-making. 
 
 
 
 
 
 
 
 
 
 


## Page 6

6 | P a g e  
 
 
5.0 User Roles: 
User roles are a way to define and manage the permissions and access levels of individuals or groups of 
users within the system. These user roles are listed in the table below: - 
User Roles 
HO Buyers 
HO HOD 
Store Buyers 
Private Level Buyers 
Private Level Warehouse Receiver 
Normal Warehouse Receiver 
Store Receiver 
Store Managers 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 


## Page 7

7 | P a g e  
 
6.0 Expected Process (TO-BE) 
6.1. Promotion Management: 
The Promotion Management System is a structured process designed to facilitate and streamline the 
planning, communication, execution, and monitoring of promotional activities within a retail organization 
using SAP master data. This flow involves multiple stakeholders, including HO (Head Office) buyers, store 
managers, store buyers, and HODs (Heads of Departments), ensuring coordinated efforts across various 
departments to effectively manage promotional items from initiation to fulfilment. 
6.1.1. Promotion: 
Purpose: The primary purpose of this Promotion Management System is to enhance the efficiency and 
accuracy of managing promotional activities by leveraging SAP master data and automated communication 
tools. The system aims to: 
The primary purpose of this project is to establish a structured and automated process for handling 
promotional items, ensuring: 
1. Accurate and Timely Data Upload: Uploading promotion lists with essential details such as article 
number, description, and unit of measure (UOM), selling price, required quantity, and submission 
end time. 
2. Efficient Communication: Triggering automated emails to store managers, store buyers, and heads 
of departments (HODs) with a link to the promotion list, ensuring all stakeholders are informed. 
3. Streamlined Data Entry and Tracking: Allowing store buyers to download the promotion list, enter 
the required quantities, and upload this data back into the system before the deadline. This step 
also involves displaying current stock and sales data. 
4. Centralized Reporting: Providing HO buyers with consolidated reports from all stores to analyse 
total required quantities and make informed decisions on stock distribution. 
5. Differentiation between Private and Normal Articles: Handling private label and normal articles 
differently to cater to their specific requirements, including stock checks, warehouse arrangements, 
and re-editing quantities. 
6. Warehouse Coordination: Ensuring that warehouse receivers manage stock dispatch accurately, 
create invoices or stock transfers, and communicate effectively with store receivers. 
7. Final Reporting and Adjustments: Generating final reports for HO buyers, HODs, and store buyers, 
and managing any discrepancies in quantity received, ensuring the process is complete and 
accurate. 
 
 
 
 
 
 
 


## Page 8

8 | P a g e  
 
6.1.1.1. Use Case: Create Promotion 
Users or Roles: HO Buyers 
Goal of the requirement: HO buyers would be able to create the Promotion list and assign to the store 
buyers. 
Pre-Conditions: 
 
1. The data for promotion list creation should be fetch from SAP (for that we have to integrate the 
system with SAP API. 
2. The HO buyer must have access to create the promotion list. And select the stores. 
 
Basic Flow: 
 
1. User logs into the Nesto solution successfully. 
2. User will navigates to the create promotion page and there the user can create the promotion list 
and select the stores for which the promotion list would be shared. 
3. Uploading promotion lists fetch from the SAP master is article number, description, and unit of 
measure (UOM), selling price, Cost, Required Quantity, and submission end time (mandatory), 
Promotion Period, Remarks, Photo attach(optional), Flyer Type(Print/PDF). Field required for the 
end time of the submission. 
 
# Field Name Element Property Remarks/Validation 
1. Promotion ID Alpha 
Numerical 
Read only System Auto generates 
2. Promotion Code Alpha 
Numerical 
Dropdown Select from the SAP Master 
3. Promotion 
Name* 
Alpha 
Numerical 
Input The user will enters the promotion 
name. 
4. Deadline date & 
Time* 
Date & Time Input 
(Calendar) 
The user will select the deadline date 
and time both. 
5. submission end 
time * 
Time Input (Time) The user will select the end time so 
before that 1 hour another store 
owners will get the notifications. 
6. Promotion 
Period 
Text Input The user will enter the period time for 
that this promotion will activated. 
 


## Page 9

9 | P a g e  
 
7. Promo Start 
date* 
Date Input 
(Calendar) 
The user will select the promotion date. 
8. Promo end 
date* 
Date Input 
(Calendar) 
The user will select the promotion date. 
9. Photo attach File Upload Input 
(Upload file) 
The user could upload the photo. 
10. Flyer 
Type(Print/PDF) 
Dropdown Selection User have to select the flyer type if 
required. 
11. Article List* Grid Input The user will enter the following details 
via grid. The user can upload the excel 
sheet in same format. 
11.1.  Serial Number*
 Article Number (code)*
 Article Description*
 UOM (Unit of measure)*
 Selling Price
 Cost
 Required Quantity*
 Remarks
 Category
 Category name
 Division (not mandatory)
o Normal (00 Cross) 
o Private Level (N1, 
N2… N9) 
Input All promotion list data will be fetch 
from the SAP and the user have to 
fetch the article via selecting the article 
code. 
 One the user select the article 
code all data will fetch and the 
user have to enter the value of 
Division and remarks. 
 The user can select multiple 
products for promotion list. 
12. Store Selection* Grid Input The user will enter the following details 
via grid. The user can upload the excel 
sheet in same format. 
12.1.  Store Code 
 Store Name 
Input All store list will be fetch via SAP and 
once user will select the store code the 
store name will auto fetch. 
 
 


## Page 10

10 | P a g e  
 
 
   The user can Select multiple stores for 
which promotion list is shared 
 
Note for Developer: Field names with (*) Asterisk symbol is mandatory, but at time of development the 
element could be increased or decreased, so please design as per the system convenience. 
4. Mentioning fields that should be fetch from the SAP for promotion list. 
 
Sl. No Masters SAP Fields 
1. Site Master with 
description with daily 
delta load 
 Site Code 
 Description 
 Created Date 
2. For Article Master  Article Code 
 Description 
 UOM 
 Department 
 Division 
3. Promotion Master  Promotion Code 
4. Current Selling Price from 
SAP 
 Article 
 Description 
 Site code 
 Current Selling price 
 From date 
 To date 
5. Daily Current stock data 
from SAP 
 Article 
 Description 
 UOM 
 Conversion 
 Storage location 
 DC stock 
 8010 Stock 
 8020 Stock 
 
 


## Page 11

11 | P a g e  
 
 
6. Daily Last 1 Month sale 
from SAP 
 Article 
 Description 
 UOM 
 Conversion 
 8010 Sale 
 8020 Stock 
 8030 Stock 
 8050 Stock 
 
 
5. HO buyer would be able to edit the data before submit means the data will be save as draft and 
the user would be able to reedit and save to the system. 
6. The user have to enter the above mentioned details for promotion list creation” 
7. Once the user will create the promotion list the respected store buyer (selected at time of promo 
list creation) and the HOD will get the triggered notifications in their system so they will get 
notified. 
8. Trigger emails to the store managers, Store buyers and HOD of various departments outlook with 
link of that promotion list. 
9. The store manager, store buyers and HOD will get the tasks in their portal and when they open 
that they would be able to view the promotion list that has been shared with them. 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
Post Conditions: 
 


## Page 12

12 | P a g e  
 
1. After promotion list creation the system will trigger emails to the store managers, Store buyers 
and HOD of various departments outlook with link of that promotion list. 
2. The HO buyer would be able to delete or increase the deadline time period if required. 
3. The promotion list should be save into database and the HO buyer would be able to view the 
promotion list that they had created. 
Business Rules and Validations: 
 
1. Only HO buyers can create the Promotion list. 
2. Only selected store buyers will receive the promotion list link and they can enter the required 
quantity. 
Assumptions: NIL 
Constraints: NIL 
Workflow: 
 HO Buyers  Input Promotion name and deadline date & time Create Promotion list  Select 
Store  Submit  Trigger emails will through the system to store buyers, store manager and 
HOD. 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 


## Page 13

13 | P a g e  
 
6.1.1.2. Use Case: Consolidated Report and Promotion List 
Users or Roles: HO Buyers 
Goal of the requirement: HO buyers would be able to view and take actions against the Promotion list. 
 
Pre-Conditions: 
 
1. The promotion list will display only if authenticated user logins. 
2. User can perform actions. 
 
Basic Flow: 
 
1. User logs into the Nesto solution successfully. 
2. After promotion list creation User will navigates to the promotion list page and there the user can 
view promotion list and actions which the user can perform. 
3. The promotion list would display the following data. 
i. Article number 
ii. Description 
iii. Unit of measure (UOM) 
iv. Selling price 
v. Cost 
vi. Required Quantity 
vii. Submission end time 
viii. Promotion Period 
ix. Remarks 
x. Photo attach 
xi. Flyer Type(Print/PDF) 
4. The HO buyer can view the following actions 
 Check Stores 
 Consolidated Report 
 Edit Consolidated Report 
 
 
 
 
 
 
 
 
 


## Page 14

14 | P a g e  
 
 
 
 
 
 
5. Via clicking on the promotion ID, the HO buyer would be able to view the created promotion and 
the article list. 
6. Via clicking on Check store the HO buyer would be able to view the details of stores for which the 
promotions would be created. 
7. The HO buyer can edit the consolidated report. In consolidated report the HO buyer would be able 
to view the required quantities entered by the store buyer 
8. HO buyers can edit the required quantity as per the availability for every stores and submit the 
report. 
9. Once HO buyer will submit the report then the report will be finalized and HO buyer would not be 
able to edit again only they can view that. 
10. In report the following details will display. 
 Promotion Name
 Promo Start Date
 Promo End Date
 Article
 Description
 RSP
 Remarks
 DC stock – Showing Total Req – Till here the report will be freeze rest columns could be 
move
 Total Qty
 8010
 8020
 8025
 


## Page 15

15 | P a g e  
 
Post Conditions: 
 
1. After edit the consolidated report submission the user would not able to edit reports. 
2. The promotion list should be save into database and the HO buyer would be able to view the 
promotion list that they had created. 
3. If the store buyer does not enter the quantity then that store buyer will get the reminder before 1 
hour. 
4. The store buyer would be able to download the Promotion list via using the search filter. 
5. The store buyer would be able to search the name of promotion list. 
 
Business Rules and Validations: 
 
1. Only HO buyers can edit the required quantity and that will save into database. 
2. Only selected store buyers will receive the promotion list link and they can enter the required 
quantity. 
3. The user would be able to edit the data before submit means the data will be save as draft and 
the user would be able to reedit and save to the system. 
4. Only respective stores would be able to view the submitted consolidated report. (only their 
respective store qty)  
5.  
4.According to the Article type the system will differentiate the normal article and private level 
articles. 
        5.System will send notifications accordingly to the warehouse owner. 
 
 
 
Assumptions: NIL 
 
Constraints: NIL 
 
 
 
Workflow: 
 
 HO buyer  View promotion list  View consolidated report  edit consolidated report 
Submit. 
 
 
 
 
 
 
 


## Page 16

16 | P a g e  
 
 
• Use Case: Email and Edit Promotion List (Required quantity) 
Users or Roles: Store Buyers 
Goal of the requirement: Store buyers will get the notifications of promotion list and can enter the 
required quantity in promotion list. 
Pre-Conditions: 
 
• The email will go to only authenticated store buyers. 
• Only their respective stores will get the notification and email 
• The store buyer can download the promotion list via the link. 
• User can perform actions. 
 
Basic Flow: 
 
1. Store buyer’s logs into the Nesto solution successfully. 
2. After login the user will get the task I task navigation pane and once user click on the task the user 
would be able to download the promo list. 
3. The user would be able to edit the download list and can upload promotion list with article and 
required quantity before the ending time. 
4. The store buyer should have to enter any qty in promotion list ( it could be 0 but not blank) 
otherwise it should throw error. 
5. The store buyers would be able to display the promotion items current stock and one month sales 
from SAP system. 30 days sale and 60 days sales need to fetch from SAP system through 
integration. Store buyers can select any of the sales 30 days or 60 days based on different 
categories. 
 
6. If user didn’t take any action in the defined time then system will disable the button. 
7. The store buyer would not able to delete the promotion list after submission from view. 
8. The user will keep the records of the pending order stores 
9. The system will trigger the email/notification again one hour before the end time to users. 
 
Post Conditions: 
 
1. The user would be able to view the updated promotion list. 
 
 
 


## Page 17

17 | P a g e  
 
Business Rules and Validations: 
 
1. Only Store buyers can enter the required quantity and that will save into database will send to HO 
buyers in report format. 
Assumptions: NIL 
Constraints: NIL 
Workflow: 
 Store buyer  get email and task  view and download promotion list  enter required quantity 
 upload the promotion list  Submit. 

## Page 18

18 | P a g e  
 
 
 
• Use Case: Check Division Articles 
Users or Roles: HO buyers and private level Buyers 
Goal of the requirement: After the promotion consolidate report entering the system will check the 
division article. 
Pre-Conditions: 
• The system will check the division article type and will 
differentiate the division articles. 
• The system will send the private level articles to 
private level buyers and normal articles to HO 
buyers. 
Basic Flow: 
 
1. Private level Buyers: 
 Private level buyers will sign in to system and will get the task in task navigation pane. 
 The private level buyers will receive private label article list with required quantity. 
 The private label buyers will see the consolidated report of private label products and re 
edit the quantity based on their knowledge. 
 The private level buyers would be able to view the Current warehouse stock. 
 The private level buyers will check the warehouse stock that stocks is available or not. 
o If available – The system will proceed to warehouse owner with list promotion 
article, qty required for stores. 
o If not available – Arrange stock in warehouse based on the excess quantity order 
from suppliers 
 After checking the system will send the details to private level warehouse owner. And 
warehouse receiver will receive GRN that display the clear requirement quantity of store. 
2. HO Buyers: 
 HO Buyers will sign in to system and will get task in task navigation pane. 
 The HO buyers will receive the normal level articles list with required quantity. 
 HO buyers need to see the consolidated report and re edit the quantity based on their 
knowledge. 
 HO buyers would be able to view the current warehouse stock 


## Page 19

19 | P a g e  
 
 The HO buyers will check the warehouse stock that stocks is available or not. 
o If available – The system will proceed to warehouse owner with list promotion 
article, qty required for stores. 
o If not available – Arrange stock in warehouse based on the excess quantity order 
from suppliers 
 After checking the system will send the details to Normal level warehouse owner. And 
warehouse receiver will receive GRN that display the clear requirement quantity of store. 
Post Conditions: 
 
1. The HO Buyers and Private level Buyers would be able to view the warehouse current stocks so 
they would be able to match the quantity and accordingly they could proceed. 
2. Checked data will move to the warehouse owners. 
3. GRN will create and move to warehouse owners. 
 
Business Rules and Validations: 
 
1. Only HO buyers can view Normal Articles and Private level buyers can view the private level 
articles. 
2. Check the warehouse stocks. 
 
Assumptions: NIL 
Constraints: NIL 
Workflow: 
1. Check division article  Normal Article  HO buyer  view consolidate report  re edit the 
consolidate report  view current warehouse stock  check stock availability  submit GRN. 
2. Check division article  private level article  private level buyers  view consolidated report  
edit consolidated report  view current warehouse stock  check stock availability  submit 
GRN. 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 

## Page 20

20 | P a g e  
 
 
• Use Case: Warehouse and Dispatch 
Users or Roles: Private level warehouse receiver and Normal warehouse receiver 
 
Goal of the requirement: After the warehouse stock the warehouse receiver will dispatch the required 
quantity. 
Pre-Conditions: 
• The user will get GRN that will display qty required quantity 
from stores. 
 
Basic Flow: 
 
1. Private level warehouse receiver: 
 User will sign in to system and will get the GRN in task navigation pane. 
 The user can view the GRN mentioned required quantity. 
 The user will check the quantity by clicking on the promotion ID and the user would be able 
to view all promotion details 
 The user would be able to enter dispatch quantity and will submit the record. 
 The record will go to the database and save into report. 
 Private level warehouse receiver dispatch the ordered quantity to different stores create 
invoice and share to stores. 
2. Normal Level Warehouse Receiver: 
 Normal level warehouse user will sign in to system and will get the GRN in task navigation 
pane. 
 The user can view the GRN mentioned required quantity and the user will check the 
quantity by clicking on the promotion ID and the user would be able to view all promotion 
details. 
 The user would be able to enter dispatch quantity and will submit the record. The record 
will go to the database and save into report. 
 Normal level warehouse receiver dispatch the ordered quantity to different stores and 
create stock transfer to stores from SAP. 
 The user will enter the STO number there. Stock transfer order using for internal transfer 
for Normal products from Normal warehouse to stores. 
Note: But in case of private label products they are creating Purchase order to transfer the items from 
private label warehouse to stores. 


## Page 21

21 | P a g e  
 
 
 
 
 
 
Post Conditions: 
 
1. The warehouse receiver would be able to view the details about the dispatch stocks. 
2. The warehouse receiver can check the previous stocks. 
 
Business Rules and Validations: 
 
1. Only warehouse receiver can dispatch the quantity and can enter it. 
2. The warehouse receiver can schedule the dispatch order. 
3. User can export the report view in excel. 
 
Assumptions: NIL 
Constraints: NIL 
Workflow: 
1. Warehouse receiver  get GRN  View required quantity  enter dispatch quantity  dispatch 
or schedule dispatch  submit. 
 
 
 
 
 


## Page 22

22 | P a g e  
 
• Use Case: Receive order quantity 
Users or Roles: Store Receiver 
Goal of the requirement: Store receiver will receive the order and will check and submit report. 
 
Pre-Conditions: 
 
• The user will get the task in task pane with promotion 
list and display the variance with ordered quantity. 
Basic Flow: 
 
1. The user would login in to the system and will be able to view the received quantity in promotion 
list. 
2. Store Receiver will receive the quantity and need to enter the received quantity and display the 
variance with ordered quantity for both normal level article and private level article separately. 
The order variance will have the following details 
 
Final output for Variance  Store code 
 Article 
 Description 
 RSP 
 Remarks 
 Ordered Qty 
 Received Qty (edit) 
 Variance (edit) 
 Indication (edit) 
o Short 
o Excess 
 
 
 
 
 
 
 
 
 
 
 
 


## Page 23

23 | P a g e  
 
3. If store receiver not received enough quantity or excess qty then the user need to confirm with 
warehouse receiver and confirmation required from DC and dispatch again for short. 
4. Then again the warehouse receiver will get the GRV and check the quantity and same process 
follow. 
5. Can download the data into excel format 
 
Post Conditions: 
 
1. The store receiver would be able to view the details of received quantity. 
 
Business Rules and Validations: 
 
1. Only store receiver can enter the received quantity and display the variance with ordered. 
 
Assumptions: NIL 
Constraints: NIL 
Workflow: 
1. Store receiver  receive the order and quantity  display order variance  enter the sort and 
excess details  generate GRV  submit. 
 
 

## Page 24

24 | P a g e  
 
• Use Case: Final Report 
Users or Roles: HO buyer, Store Buyer and HOD 
 
Goal of the requirement: Report view. 
 
The final reports to be generated and disseminated to HO buyers, HODs, and store buyers are designed to 
provide comprehensive insights into the promotional activities, stock management and flow across the 
entire organization. 
These reports will enable stakeholders to make informed decisions, ensure transparency, and facilitate 
effective coordination between departments. 
The key components of these final reports are defined as follows: 
 
Pre-Conditions: 
 
• For report the user have to enter the date filter and the user 
would be able to view the report. 
 
Basic Flow: 
 
1. The following data will display into the report section. 
 
Final Report for HO buyers  Article 
 Description 
 RSP 
 Remarks 
 Total Qty 
 Store Code (8010 / 8020 …) 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 


## Page 25

25 | P a g e  
 
• Final Workflow 
 
 
 
 
 
 
 


## Page 26

26 | P a g e  
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
  