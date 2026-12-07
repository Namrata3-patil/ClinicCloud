// dashboard.js (FINAL - Enforces Profile Check)
document.addEventListener("DOMContentLoaded", () => {
    const auth = firebase.auth();
    const db 	= firebase.firestore();

    auth.onAuthStateChanged(async (user) => {
        if (!user) {
            window.location.href = "index.html";
            return;
        }

        const userRole = user.email.toLowerCase() === "doctor@clinic.com" ? "doctor" : "patient";
        loadDashboardData(userRole, user.uid);
    });

    async function loadDashboardData(userRole, userUid) {
        const db = firebase.firestore();

        if (userRole === "patient") {
            const patientDoc = await db.collection("patients").doc(userUid).get();
            const patientData = patientDoc.data();

            // CRITICAL CHECK: If any essential field is missing, redirect the patient to update their profile
            if (!patientData || !patientData['full name'] || !patientData.phone || !patientData.dob) {
                console.warn("Patient profile incomplete. Redirecting to profile page (patients.html).");
                window.location.href = "patients.html"; 
                return; // Stop loading the dashboard widgets
            }
        }
        
        // --- Doctor/Completed Patient Dashboard Loading ---
        try {
            if (userRole === "doctor") {
                // Doctor sees ALL
                const patientSnap 	  = await db.collection("users").get();
                const appointmentsSnap 	= await db.collection("appointments").get();
                const prescriptionsSnap = await db.collection("prescriptions").get();

                updateCount("#total-patients", patientSnap.size);
                updateCount("#today-appointments", appointmentsSnap.size);
                updateCount("#total-prescriptions", prescriptionsSnap.size);

            } else {
                // Patient sees ONLY their own data (Filtered queries)
                
                const userDoc = await db.collection("users").doc(userUid).get();
                const patientCount = userDoc.exists ? 1 : 0; 
                
                const appointmentsSnap = await db.collection("appointments")
                                                 .where("uid", "==", userUid) 
                                                 .get();
                                                 
                const prescriptionsSnap = await db.collection("prescriptions")
                                                  .where("uid", "==", userUid)
                                                  .get();
                
                updateCount("#total-patients", patientCount);
                updateCount("#today-appointments", appointmentsSnap.size);
                updateCount("#total-prescriptions", prescriptionsSnap.size);
            }
        } catch (err) {
            console.error("Error loading dashboard data:", err);
        }
    }

    // Update UI counts (Uses CORRECT HTML IDs)
    function updateCount(selector, count) {
        const el = document.querySelector(selector);
        if (el) {
            el.textContent = count;
        } else {
             console.warn(`UI element with selector ${selector} not found.`);
        }
    }

    // Logout
    document.addEventListener("click", (e) => {
        if (e.target.closest("#logout-btn")) {
            e.preventDefault();
            auth.signOut().then(() => {
                window.location.href = "index.html";
            });
        }
    });
});