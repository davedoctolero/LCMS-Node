const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin SDK
const serviceAccount = require('./lcs-isu-firebase-adminsdk.json');

// Check if Firebase is already initialized
let app;
try {
    app = admin.app('leaveRequests');
} catch (error) {
    app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id
    }, 'leaveRequests');
}

const db = app.firestore();

// Function to extract first name from employee name (same as employee upload script)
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

// Function to generate employee ID (same logic as employee upload script)
function generateEmployeeId(employeeName, department) {
    const cleanName = employeeName.replace(/[^a-zA-Z0-9]/g, '');
    const cleanDepartment = department.replace(/[^a-zA-Z0-9]/g, '');
    return `${cleanName}_${cleanDepartment}`.toLowerCase();
}

// Function to format date from MM/DD/YY to YYYY-MM-DD
function formatDate(dateStr) {
    // Handle dates like "1/13/23" or "1/13/2023"
    const parts = dateStr.split('/');
    if (parts.length === 3) {
        let month = parts[0].padStart(2, '0');
        let day = parts[1].padStart(2, '0');
        let year = parts[2];

        // Convert 2-digit year to 4-digit year
        if (year.length === 2) {
            year = '20' + year;
        }

        return `${year}-${month}-${day}`;
    }
    return dateStr; // Return original if format is unexpected
}

// Function to map leave types to the format expected in Firestore
function mapLeaveType(leaveType) {
    const leaveTypeMapping = {
        'Vacation Leave': 'vacation',
        'Vaction Leave': 'vacation',
        'Sick Leave': 'sick',
        'Force Leave': 'force',
        'Mandatory Leave': 'mandatory',
        'Maternity Leave': 'maternity',
        'Paternity Leave': 'paternity',
        'Parental Leave': 'parental',
        'Emergency Leave': 'emergency',
        'Calamity Leave': 'emergency_calamity',
        'Study Leave': 'study',
        'Solo Parent Leave': 'solo_parent',
        'Special Privilege Leave': 'special_privilege',
        'Special Privelege Leave': 'special_privilege',
        'VAWC Leave': 'vawc',
        'Special Leave Benefits for Women': 'special_women',
        'Rehabilitation Leave': 'rehabilitation',
        'Adoption Leave': 'adoption'
    };

    return leaveTypeMapping[leaveType] || 'vacationLeave'; // Default to vacation leave
}

// Function to transform leave request data to Firestore format
function transformLeaveRequestToFirestore(leaveRequest) {
    const firstName = extractFirstName(leaveRequest["Employee Name"]);
    const employeeId = generateEmployeeId(leaveRequest["Employee Name"], leaveRequest["Department"]);
    const email = `${firstName}@gmail.com`;

    const startDate = formatDate(leaveRequest["Start Date"]);

    return {
        createdAt: new Date(startDate).toISOString(),
        department: leaveRequest.Department,
        designation: leaveRequest.Designation,
        employeeEmail: email,
        employeeId: employeeId,
        employeeName: leaveRequest["Employee Name"].trim(),
        endDate: formatDate(leaveRequest["End Date"]),
        startDate: formatDate(leaveRequest["Start Date"]),
        leaveType: mapLeaveType(leaveRequest["Leave Type"]),
        numberOfDays: parseInt(leaveRequest["Days Taken"]) || 1,
        reasonNotes: `Leave request for ${leaveRequest["Leave Type"]} - ${leaveRequest.Month}`,
        status: "approved", // Set as approved since both HR and supervisor approved
        hrApproval: {
            approvedAt: new Date().toISOString(),
            approvedBy: "483xxdTxnmZ661t01rUWHPTVVzc2",
            comments: "Approved by HR",
            status: "approved"
        },
        supervisorApproval: {
            approvedAt: new Date().toISOString(),
            approvedBy: "483xxdTxnmZ661t01rUWHPTVVzc2",
            comments: "Approved by supervisor",
            status: "approved"
        },
        supportingDocuments: []
    };
}

// Main upload function
async function uploadLeaveRequestData() {
    try {
        console.log('Starting leave request data upload to Firestore...');

        // Read leave request data
        const leaveRequestDataPath = path.join(__dirname, 'data', 'data_leave_requests.json');
        const leaveRequestData = JSON.parse(fs.readFileSync(leaveRequestDataPath, 'utf8'));

        console.log(`Found ${leaveRequestData.length} leave requests to upload`);

        // Get reference to leaveRequests collection
        const leaveRequestsCollection = db.collection('leaveRequests');

        let successCount = 0;
        let errorCount = 0;

        // Process leave requests in batches to avoid overwhelming Firestore
        const batchSize = 10;

        for (let i = 0; i < leaveRequestData.length; i += batchSize) {
            const batch = leaveRequestData.slice(i, i + batchSize);
            const promises = batch.map(async (leaveRequest, index) => {
                try {
                    const transformedLeaveRequest = transformLeaveRequestToFirestore(leaveRequest);

                    // Generate a unique document ID using timestamp and employee info
                    const timestamp = new Date(transformedLeaveRequest.startDate).getTime();
                    const cleanName = transformedLeaveRequest.employeeName.replace(/[^a-zA-Z0-9]/g, '');
                    const docId = `${timestamp}_${cleanName}_${transformedLeaveRequest.leaveType}`.toLowerCase();

                    await leaveRequestsCollection.doc(docId).set(transformedLeaveRequest);

                    console.log(`✅ Uploaded: ${transformedLeaveRequest.employeeName} - ${leaveRequest["Leave Type"]} (${i + index + 1}/${leaveRequestData.length})`);
                    return { success: true, name: transformedLeaveRequest.employeeName };
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : String(error);
                    console.error(`❌ Error uploading leave request for ${leaveRequest["Employee Name"]}: ${errorMessage}`);
                    return { success: false, name: leaveRequest["Employee Name"], error: errorMessage };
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
            if (i + batchSize < leaveRequestData.length) {
                await new Promise(resolve => setTimeout(resolve, 1000));
            }
        }

        console.log('\n📊 Upload Summary:');
        console.log(`✅ Successfully uploaded: ${successCount} leave requests`);
        console.log(`❌ Failed uploads: ${errorCount} leave requests`);
        console.log(`📁 Total processed: ${leaveRequestData.length} leave requests`);

        if (errorCount === 0) {
            console.log('\n🎉 All leave requests have been successfully uploaded to Firestore!');
        } else {
            console.log('\n⚠️  Some leave requests failed to upload. Check the error messages above.');
        }

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error('❌ Fatal error during upload:', errorMessage);
        process.exit(1);
    } finally {
        // Clean up Firebase connection
        try {
            await app.delete();
        } catch (error) {
            console.log('Firebase app cleanup completed');
        }
    }
}

// Run the upload
uploadLeaveRequestData();