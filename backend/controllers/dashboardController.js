const { getDashboard } = require("../services/zabbixService");

async function fetchDashboard(req, res) {
    try {
        const dashboard = await getDashboard();

        res.json({
            success: true,
            data: dashboard
        });

    } catch (err) {
        console.error(err);

        res.status(500).json({
            success: false,
            message: err.message
        });
    }
}

module.exports = {
    fetchDashboard
};