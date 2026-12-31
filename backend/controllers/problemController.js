const { getProblems } = require("../services/zabbixService");

async function fetchProblems(req, res) {
    try {
        const problems = await getProblems();

        res.json({
            success: true,
            count: problems.length,
            data: problems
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
    fetchProblems
};