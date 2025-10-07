const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin SDK
const serviceAccount = require('./lcs-isu-firebase-adminsdk.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.project_id
});

const db = admin.firestore();

// Default leave credits structure
const defaultLeaveCredits = {
    adoptionLeave: {
        days: 2,
        remaining: 2,
        title: "Adoption Leave",
        used: 0
    },
    emergencyCalamityLeave: {
        days: 2,
        remaining: 2,
        title: "Special Emergency (Calamity) Leave",
        used: 0
    },
    mandatoryLeave: {
        days: 5,
        remaining: 5,
        title: "Mandatory/Forced Leave",
        used: 0
    },
    maternityLeave: {
        days: 2,
        remaining: 2,
        title: "Maternity Leave",
        used: 0
    },
    paternityLeave: {
        days: 2,
        remaining: 2,
        title: "Paternity Leave",
        used: 0
    },
    rehabilitationLeave: {
        days: 2,
        remaining: 2,
        title: "Rehabilitation Privilege",
        used: 0
    },
    sickLeave: {
        days: 10,
        remaining: 10,
        title: "Sick Leave",
        used: 0
    },
    soloParentLeave: {
        days: 7,
        remaining: 7,
        title: "Solo Parent Leave",
        used: 0
    },
    specialPrivilegeLeave: {
        days: 3,
        remaining: 3,
        title: "Special Privilege Leave",
        used: 0
    },
    specialWomenLeave: {
        days: 60,
        remaining: 60,
        title: "Special Leave Benefits for Women",
        used: 0
    },
    studyLeave: {
        days: 2,
        remaining: 2,
        title: "Study Leave",
        used: 0
    },
    vacationLeave: {
        days: 15,
        remaining: 15,
        title: "Vacation Leave",
        used: 0
    },
    vawcLeave: {
        days: 10,
        remaining: 10,
        title: "10-Day VAWC Leave",
        used: 0
    }
};

// Function to extract first name from employee name
function extractFirstName(employeeName) {
    // Handle different name formats and clean up
    const cleaned = employeeName.trim();

    // Split by comma first (Last, First format)
    if (cleaned.includes(',')) {
        const parts = cleaned.split(',');
        if (parts.length >= 2) {
            return parts[1].trim().split(' ')[0].toLowerCase();
        }
    }

    // If no comma, assume first word is first name
    const parts = cleaned.split(' ');
    return parts[0].toLowerCase();
}

// Function to transform employee data to user format
function transformEmployeeToUser(employee) {
    const firstName = extractFirstName(employee["Employee Name"]);

    return {
        name: employee["Employee Name"].trim(),
        email: `${firstName}@gmail.com`,
        phone: "09767647321",
        address: "Cauayan City Isabela",
        gender: employee.Gender === "M" ? "Male" : "Female",
        department: employee.Department,
        designation: employee.Designation,
        role: "employee",
        leaveCredits: defaultLeaveCredits,
        createdAt: new Date().toISOString()
    };
}

// Main upload function
async function uploadEmployeeData() {
    try {
        console.log('Starting employee data upload to Firestore...');

        // Read employee data
        const employeeDataPath = path.join(__dirname, 'data', 'data_employee.json');
        const employeeData = JSON.parse(fs.readFileSync(employeeDataPath, 'utf8'));

        console.log(`Found ${employeeData.length} employees to upload`);

        // Get reference to employees collection
        const usersCollection = db.collection('employees');

        let successCount = 0;
        let errorCount = 0;

        // Process employees in batches to avoid overwhelming Firestore
        const batchSize = 10;

        for (let i = 0; i < employeeData.length; i += batchSize) {
            const batch = employeeData.slice(i, i + batchSize);
            const promises = batch.map(async (employee, index) => {
                try {
                    const userData = transformEmployeeToUser(employee);

                    // Use a combination of name and department as document ID to avoid duplicates
                    const cleanName = userData.name.replace(/[^a-zA-Z0-9]/g, '');
                    const cleanDepartment = userData.department.replace(/[^a-zA-Z0-9]/g, '');
                    const docId = `${cleanName}_${cleanDepartment}`.toLowerCase();

                    await usersCollection.doc(docId).set(userData);

                    console.log(`✅ Uploaded: ${userData.name} (${i + index + 1}/${employeeData.length})`);
                    return { success: true, name: userData.name };
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : String(error);
                    console.error(`❌ Error uploading ${employee["Employee Name"]}: ${errorMessage}`);
                    return { success: false, name: employee["Employee Name"], error: errorMessage };
                }
            });

            const results = await Promise.all(promises);

            // Count successes and errors
            results.forEach(result => {
                if (result.success) {
                    successCount++;
                } else {
                    errorCount++;
                }
            });

            // Add a small delay between batches
            if (i + batchSize < employeeData.length) {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        console.log('\n📊 Upload Summary:');
        console.log(`✅ Successfully uploaded: ${successCount} employees`);
        console.log(`❌ Failed uploads: ${errorCount} employees`);
        console.log(`📁 Total processed: ${employeeData.length} employees`);

        if (errorCount === 0) {
            console.log('\n🎉 All employees have been successfully uploaded to Firestore!');
        } else {
            console.log('\n⚠️  Some employees failed to upload. Check the error messages above.');
        }

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('❌ Fatal error during upload:', errorMessage);
        process.exit(1);
    } finally {
        // Clean up Firebase connection
        admin.app().delete();
    }
}

// Run the upload
uploadEmployeeData();