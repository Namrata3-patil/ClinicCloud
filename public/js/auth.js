// auth.js (DEFINITIVE FINAL FIX for Registration Storage)
// Paste this file into your project (replaces existing auth.js)
// NOTE: Assumes firebaseConfig is defined globally and firebase SDK is loaded.

document.addEventListener('DOMContentLoaded', () => {
    // --- Firebase Init ---
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    const auth = firebase.auth();
    const db = firebase.firestore();

    const STAFF_EMAILS = ["doctor@clinic.com"];

    // ---------------------------
    // Auth state listener
    // ---------------------------
    auth.onAuthStateChanged(async (user) => {
        const currentPage = location.pathname.split('/').pop() || "index.html";
        const isAuthPage = ["index.html", "register.html"].includes(currentPage);
        const isProtectedPage = ["dashboard.html", "patients.html", "appointments.html", "prescriptions.html"].includes(currentPage);

        if (!user) {
            if (isProtectedPage) {
                window.location.href = "index.html";
            }
            return;
        }

        try {
            const userDocRef = db.collection("users").doc(user.uid);
            const userDoc = await userDocRef.get();
            let role = "patient";
            let profileCreated = userDoc.exists;

            if (!profileCreated) {
                // --- CRITICAL DATA RETRIEVAL ---
                const tempRegData = sessionStorage.getItem('temp-reg-data');
                
                // If temporary data is missing, we cannot create the profile yet.
                if (!tempRegData) {
                    console.warn("User authenticated but temporary registration data is missing. Skipping profile creation.");
                    // Allow navigation to continue if user landed on protected page
                    if (isAuthPage) {
                        window.location.href = "dashboard.html";
                    }
                    return;
                }

                const { name = "", dob = "", gender = "", phone = "" } = JSON.parse(tempRegData);
                sessionStorage.removeItem('temp-reg-data'); // Clean up immediately

                role = STAFF_EMAILS.includes(user.email.toLowerCase()) ? "staff" : "patient";

                console.log("🟡 First-time login: Creating user profile data for:", user.uid);
                await userDocRef.set({
                    uid: user.uid,
                    name,
                    email: user.email.toLowerCase(),
                    dob,
                    gender,
                    phone,
                    role,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                
                profileCreated = true;
                
                // --- CRITICAL: Auto-create document in /patients collection for staff forms ---
                // You must have patient data available in the /patients collection for the dropdown and forms to work.
                await db.collection("patients").doc(user.uid).set({
                    uid: user.uid, // Document ID of the patient record is the UID
                    'full name': name, 
                    email: user.email.toLowerCase(),
                    phone: phone,
                    dob: dob,
                    gender: gender,
                    // Initialize empty fields for future updates
                    address: "",
                    medicalhistory: "",
                    allergies: "",
                    'search terms': [(name || '').toLowerCase(), (phone || '').replace(/\D/g, '')],
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            } else {
                role = userDoc.data().role || (STAFF_EMAILS.includes(user.email.toLowerCase()) ? "staff" : "patient");
            }

            if (isAuthPage) {
                window.location.href = "dashboard.html";
                return;
            }

            // show/hide UI elements based on role
            document.querySelectorAll(".staff-only").forEach(el => {
                el.style.display = role === "staff" ? "block" : "none";
            });
            document.querySelectorAll(".patient-only").forEach(el => {
                el.style.display = role === "patient" ? "block" : 'none';
            });
        } catch (err) {
            console.error("Role load/Profile creation error:", err);
        }
    });

    // ---------------------------
    // Login form (No changes)
    // ---------------------------
    const loginForm = document.getElementById("login-form");
    if (loginForm) {
        loginForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const email = e.target["email"].value.toLowerCase();
            const password = e.target["password"].value;

            auth.signInWithEmailAndPassword(email, password)
                .catch(error => {
                    const loginErrorEl = document.getElementById("login-error");
                    if (loginErrorEl) loginErrorEl.textContent = error.message;
                    else alert(error.message);
                });
        });
    }

    // ---------------------------
    // Registration form (MODIFIED for temporary storage)
    // ---------------------------
    const registerForm = document.getElementById("register-form");
    if (registerForm) {
        registerForm.addEventListener("submit", async (e) => {
            e.preventDefault();

            const email = e.target["reg-email"].value.toLowerCase();
            const password = e.target["reg-password"].value;
            
            // Collect all form data to store temporarily
            const name = e.target["name"]?.value || "";
            const dob = e.target["dob"]?.value || "";
            const gender = e.target["gender"]?.value || "";
            const phone = e.target["phone"]?.value || "";

            try {
                // 1. Store form data temporarily *before* auth creation
                sessionStorage.setItem('temp-reg-data', JSON.stringify({ name, dob, gender, phone }));

                // 2. Create the user account (Triggers onAuthStateChanged)
                await auth.createUserWithEmailAndPassword(email, password);
                
            } catch (error) {
                // Clean up session storage if authentication fails
                sessionStorage.removeItem('temp-reg-data');
                
                const regErrorEl = document.getElementById("reg-error");
                if (regErrorEl) regErrorEl.textContent = error.message;
                else alert(error.message);
            }
        });
    }

    // ---------------------------
    // Logout (No changes)
    // ---------------------------
    document.addEventListener("click", (e) => {
        if (e.target.closest("#logout-btn")) {
            e.preventDefault();
            auth.signOut().then(() => window.location.href = "index.html");
        }
    });
});
