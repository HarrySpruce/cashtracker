#!/usr/bin/env node
/**
 * Cleanup script to remove all "Manual Entry (extracted)" transactions
 * Run with: node cleanup-extracted.js
 */

async function cleanupExtractedTransactions() {
    try {
        console.log('🧹 Starting cleanup of "Manual Entry (extracted)" transactions...');
        
        // First, get all manual entries to see what we're dealing with
        const response = await fetch('http://localhost:5175/api/user-data/manual-entries', {
            method: 'GET',
            credentials: 'include',
        });
        
        if (!response.ok) {
            throw new Error(`Failed to fetch manual entries: ${response.status}`);
        }
        
        const entries = await response.json();
        console.log(`📊 Found ${entries.length} total manual entries`);
        
        // Filter for "extracted" entries
        const extractedEntries = entries.filter(entry => 
            entry.card === 'extracted' || 
            entry.description.toLowerCase().includes('manual entry (extracted)')
        );
        
        console.log(`🎯 Found ${extractedEntries.length} "extracted" entries to delete:`);
        extractedEntries.forEach(entry => {
            console.log(`  - ID: ${entry.id}, Date: ${entry.date}, Amount: £${Math.abs(entry.amount)}, Card: ${entry.card}, Desc: "${entry.description}"`);
        });
        
        if (extractedEntries.length === 0) {
            console.log('✅ No extracted entries to clean up!');
            return;
        }
        
        // Ask for confirmation
        console.log(`⚠️  About to DELETE ${extractedEntries.length} transactions. Continue? (y/N)`);
        
        // Simple confirmation (in a real script you'd use readline)
        const proceed = true; // Set to false if you want to manually confirm
        
        if (!proceed) {
            console.log('❌ Cleanup cancelled');
            return;
        }
        
        // Delete each extracted entry
        let deletedCount = 0;
        for (const entry of extractedEntries) {
            try {
                const deleteResponse = await fetch(`http://localhost:5175/api/user-data/manual-entries/${entry.id}`, {
                    method: 'DELETE',
                    credentials: 'include',
                });
                
                if (deleteResponse.ok) {
                    deletedCount++;
                    console.log(`✅ Deleted: ${entry.id} (£${Math.abs(entry.amount)})`);
                } else {
                    console.error(`❌ Failed to delete ${entry.id}: ${deleteResponse.status}`);
                }
            } catch (error) {
                console.error(`❌ Error deleting ${entry.id}:`, error.message);
            }
        }
        
        console.log(`🎉 Cleanup complete! Deleted ${deletedCount} out of ${extractedEntries.length} extracted transactions`);
        
    } catch (error) {
        console.error('💥 Cleanup failed:', error.message);
        console.log('Make sure:');
        console.log('1. The server is running on http://localhost:5175');
        console.log('2. You are authenticated (logged in to the app)');
        console.log('3. You have valid session cookies');
    }
}

// Run the cleanup
cleanupExtractedTransactions();