---
title: "Create a basic CAP project with local data"
date: 2026-12-27
description: "How to create a basic CAP project that uses data from CSV file on a local or mockup server."
topics: ["cap", "csv"]
---

## Pre-requisites
### Environment
* BAS (Business Application Studio)  or
* Visual Studio Code

You can create a CAP application either on BAS (Business Application Studio) or directly on your system using Visual Studio Code.
> You can request for a free sandbox BAS system here [Practice System for BAS](https://learning.sap.com/practice-systems/sap-business-application-studio-sandbox)

## Step 1: Create a project
Once you are inside either of BAS or VS Code, create a new folder in the following path "/home/user/projects/".

Open a terminal (Menu > Terminal > New terminal) and type following command to create a project called cap-bookshop.
```powershell
mkdir projects/cap-bookshop
```

![create project cap bookshop](/CapM/assets/uploads/create-project-cap-bookshop-1798351629270.png)

Now, open the folder you just created. (Menu > File > Open Folder)

![open project cap bookshop](/CapM/assets/uploads/open-project-cap-bookshop.png)

## Step 2: Install Dependencies
### Step 2.1: Open the terminal again and type 
```powershell
npm i -g @sap/cds
```

> 💡Note: If you are on Visual Studio Code on your local system. You might need to install Node.js (Follow the instructions here to [Install Node.js](https://nodejs.org/en/download))

### Step 2.2: Following shell command will initialize your project.
```powershell
cds init --nodejs
```
We can see few files and folder created on the right side (Project window).

![cds init cap bookshop](/CapM/assets/uploads/cds-init-cap-bookshop.png)

### Step 2.3: Now, we have to run following command so that 'cds watch' and 'cds run' won't fail.
```powershell
npm install
```
This command will create a node_modules project folder.

**In the following article, we will create following artifacts - **
* CDS entity
* CSV Data
* Expose CDS as OData Service

## Step 3: Create a CDS entity
Right click on DB folder and create a new file called 'BooksModel.cds'. Write the following code in this file.
```javascript
// Namespace will be used in creating service and cds data in the next steps.
namespace db.bookshop;

// This creates an entity called Book with predefined data types.
entity Book{
    key ID : UUID;
    title  : String;
    author : String;
    stock  : Integer;
}
```

## Step 4: Create a csv file to store data locally
1. Right click on 'db' and create a new folder called 'data' .
2. Right click on 'data' and create a new filed called 'db-bookshop.book.csv'.
> Naming convention of csv file is important. 'db-bookshop' is represents namespace and '.book' represents the entity name. Use below image to understand the reference.

![csv file cap bookshop](/CapM/assets/uploads/csv-file-cap-bookshop.png)

**Insert following data in your CSV file. (You can use chatgpt to create more such records.)**
```csv
ID;title;author;stock
1e02f698-cf6d-4c12-8d81-e73a6c570001;The Lantern Garden;Mira Bennett;24
1e02f698-cf6d-4c12-8d81-e73a6c570002;Beyond the Silver River;Daniel Reyes;13
1e02f698-cf6d-4c12-8d81-e73a6c570003;A Map of Quiet Places;Priya Shah;8
1e02f698-cf6d-4c12-8d81-e73a6c570004;The Clockmaker's Orchard;Elias Morgan;17
1e02f698-cf6d-4c12-8d81-e73a6c570005;Stars Over Cedar Bay;Nora Chen;31
```

## Step 4: Create a new file 'BooksModel.cds' in the 'srv' folder. This name will be similar to what we have created in the step 3.
Insert the following code.
```javascript
//------ namaspace-------alias----------CDS Entity location//
using { db.bookshop as bookshop } from '../db/BooksModel';

// api_bookshop will be used on URI to call the service.
service api_bookshop{
// Books will be the entity set name
    entity Books as projection on bookshop.Book;
}
```
Look at the following GET request to get an idea how this service and entity name will be used.
```http
GET http://localhost:4004/odata/v4/api-bookshop/Books?$filter=stock lt 8
```

## Step 5: Run the following command in terminal to mock a server locally
```powershell
cds watch
```
This is what we get in the terminal output.

![cds watch cap bookshop](/CapM/assets/uploads/cds-watch-cap-bookshop.png)

The mockup server is available on the URL 'http://localhost:4004' and your service at '/odata/v4/api-bookshop'.
> Please note that we have written api_bookshop(underscore) in the service file but in the URL, this is exposed with a -(hyphen).

## Step 6: Test the OData service

In the terminal output, click on the url (localhost:4004) along with **'ctrl'**, and the following page loads. 

![odata books get cap bookshop](/CapM/assets/uploads/odata-books-get-cap-bookshop.png)

Click on Books and you will be able to see the data load from **CSV** file.

![odata books get output cap bookshop](/CapM/assets/uploads/odata-books-get-output-cap-bookshop.png)

## Bonus: Better or Alternate way to test the service
 
Create a file in /srv/ folder called 'odata.http' and write your GET or POST request in the file and click on SEND_REQUEST button as highlighted below.

![odata books get filter cap bookshop](/CapM/assets/uploads/odata-books-get-filter-cap-bookshop.png)
